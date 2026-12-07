//! Replay of real Solana transactions (PRD §9.5, FR-41 and FR-42).
//!
//! `solana-replay` reads a sample of mainnet blocks and writes a
//! [`ReplaySample`]: an exact histogram of the transactions, never the
//! transactions themselves. This module answers RQ2 on it: if every
//! signature were replaced by another scheme, how many transactions would
//! no longer fit in 1232 or 4096 bytes? Each histogram entry goes through
//! [`tx_size`], so the replay adds no size formula of its own.

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::math::mul;
use crate::params::ParamSet;
use crate::provenance::Trace;
pub use crate::tx::TxVersion;
use crate::tx::{SigComponent, TxInput, tx_size};

/// Version of the [`ReplaySample`] file format.
pub const SAMPLE_FORMAT: u32 = 1;

/// What a transaction does, as far as the replay needs to know.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Category {
    /// Only calls the Vote program.
    Vote,
    /// A single System transfer, the case of `params/solana.toml`.
    Transfer,
    Other,
}

/// How the sample was taken: enough to replay the collection.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SampleMeta {
    /// RPC endpoint read (public, read-only).
    pub rpc: String,
    pub epoch: u64,
    pub first_slot: u64,
    pub last_slot: u64,
    /// Sampling method, in words.
    pub sampling: String,
    pub blocks_requested: u64,
    pub blocks_read: u64,
    /// Slots tried that returned no block: skipped by their leader, or not
    /// available from the RPC. Several can belong to one sampled interval.
    pub blocks_skipped: u64,
    /// Collection date, `YYYY-MM-DD`.
    pub collected: String,
    pub collector_commit: String,
    pub rustc: String,
}

/// One cell of the histogram: `count` transactions share these values.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SampleEntry {
    pub version: TxVersion,
    pub category: Category,
    /// Signature count of the transaction.
    pub signatures: u64,
    /// Everything but the signature section (count prefix and signatures).
    pub message_bytes: u64,
    pub count: u64,
}

/// Content of a `data/replay/*.json` file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReplaySample {
    pub format: u32,
    pub meta: SampleMeta,
    pub entries: Vec<SampleEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReplayInput {
    pub sample: ReplaySample,
    /// Each variant replaces every signature of every transaction by these
    /// component(s). `[{"scheme": "ed25519"}]` gives back the observed sizes.
    pub variants: Vec<Vec<SigComponent>>,
}

/// Transactions above each limit, out of `transactions`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Overflow {
    pub transactions: u64,
    pub over_legacy: u64,
    pub over_v1: u64,
    /// Shares in units of 1/10000, rounded to the nearest.
    pub over_legacy_permyriad: u64,
    pub over_v1_permyriad: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VariantResult {
    pub signature: Vec<SigComponent>,
    pub all: Overflow,
    pub without_votes: Overflow,
    /// Size at each percent of the transactions, 0 to 100 (101 values):
    /// `quantiles_bytes[50]` is the median, `[100]` the largest.
    pub quantiles_bytes: Vec<u64>,
}

/// Transactions sharing one value of the observed sample.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Share<T> {
    pub value: T,
    pub transactions: u64,
    /// Share of the sample, in units of 1/10000, rounded to the nearest.
    pub permyriad: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ReplayResult {
    pub meta: SampleMeta,
    pub transactions: u64,
    pub by_category: Vec<Share<Category>>,
    pub by_version: Vec<Share<TxVersion>>,
    pub by_signatures: Vec<Share<u64>>,
    pub variants: Vec<VariantResult>,
    /// Parameters used by the size computation. The sample itself is a
    /// measurement: see `meta`.
    pub trace: Trace,
}

fn permyriad(part: u64, whole: u64) -> Result<u64> {
    if whole == 0 {
        return Ok(0);
    }
    let scaled = mul("replay share", &[u128::from(part), 10_000])?;
    let whole = u128::from(whole);
    u64::try_from((scaled + whole / 2) / whole).map_err(|_| Error::Overflow("replay share"))
}

fn overflow(transactions: u64, over_legacy: u64, over_v1: u64) -> Result<Overflow> {
    Ok(Overflow {
        transactions,
        over_legacy,
        over_v1,
        over_legacy_permyriad: permyriad(over_legacy, transactions)?,
        over_v1_permyriad: permyriad(over_v1, transactions)?,
    })
}

fn add(total: &mut u64, n: u64) -> Result<()> {
    *total = total
        .checked_add(n)
        .ok_or(Error::Overflow("replay transaction count"))?;
    Ok(())
}

/// Counts per distinct value, in ascending order of value.
fn shares<T: Ord + Copy>(
    entries: &[SampleEntry],
    key: impl Fn(&SampleEntry) -> T,
) -> Result<Vec<Share<T>>> {
    let mut out: std::collections::BTreeMap<T, u64> = std::collections::BTreeMap::new();
    let mut total = 0;
    for e in entries {
        add(out.entry(key(e)).or_default(), e.count)?;
        add(&mut total, e.count)?;
    }
    out.into_iter()
        .map(|(value, transactions)| {
            Ok(Share {
                value,
                transactions,
                permyriad: permyriad(transactions, total)?,
            })
        })
        .collect()
}

/// Nearest-rank quantiles at every percent of a weighted list of sizes.
fn quantiles(mut sizes: Vec<(u64, u64)>, total: u64) -> Vec<u64> {
    sizes.sort_unstable();
    let total = u128::from(total);
    let mut out = Vec::with_capacity(101);
    let mut it = sizes.iter();
    let mut current = it.next();
    let mut seen: u128 = current.map_or(0, |&(_, n)| u128::from(n));
    for p in 0..=100u128 {
        // Rank of the p-th percentile, 1-based, at least 1.
        let rank = ((p * total).div_ceil(100)).max(1);
        while seen < rank {
            match it.next() {
                Some(next) => {
                    current = Some(next);
                    seen += u128::from(next.1);
                }
                None => break,
            }
        }
        out.push(current.map_or(0, |&(size, _)| size));
    }
    out
}

fn check_sample(sample: &ReplaySample) -> Result<()> {
    if sample.format != SAMPLE_FORMAT {
        return Err(Error::InvalidInput(format!(
            "replay sample format {} (this build reads {SAMPLE_FORMAT})",
            sample.format
        )));
    }
    if sample.entries.is_empty() {
        return Err(Error::InvalidInput("the replay sample is empty".into()));
    }
    if let Some(e) = sample
        .entries
        .iter()
        .find(|e| e.signatures == 0 || e.count == 0)
    {
        return Err(Error::InvalidInput(format!(
            "replay entry with {} signature(s) and count {}: both must be positive",
            e.signatures, e.count
        )));
    }
    Ok(())
}

/// FR-42: shares of real transactions above 1232 and 4096 bytes, for each
/// signature variant.
pub fn replay(params: &ParamSet, input: &ReplayInput) -> Result<ReplayResult> {
    let sample = &input.sample;
    check_sample(sample)?;
    if input.variants.is_empty() {
        return Err(Error::InvalidInput(
            "at least one signature variant is required".into(),
        ));
    }
    let mut transactions = 0;
    for e in &sample.entries {
        add(&mut transactions, e.count)?;
    }
    let mut trace = Trace::default();
    let mut variants = Vec::with_capacity(input.variants.len());
    for signature in &input.variants {
        let (mut legacy, mut v1) = (0, 0);
        let (mut votes, mut votes_legacy, mut votes_v1) = (0, 0, 0);
        let mut sizes = Vec::with_capacity(sample.entries.len());
        for e in &sample.entries {
            let r = tx_size(
                params,
                &TxInput {
                    signers: e.signatures,
                    message_bytes: Some(e.message_bytes),
                    signature: signature.clone(),
                    version: e.version,
                },
            )?;
            trace.merge(&r.trace);
            let is_vote = e.category == Category::Vote;
            if is_vote {
                add(&mut votes, e.count)?;
            }
            if !r.legacy.fits {
                add(&mut legacy, e.count)?;
                if is_vote {
                    add(&mut votes_legacy, e.count)?;
                }
            }
            if !r.v1.fits {
                add(&mut v1, e.count)?;
                if is_vote {
                    add(&mut votes_v1, e.count)?;
                }
            }
            sizes.push((r.total_bytes, e.count));
        }
        variants.push(VariantResult {
            signature: signature.clone(),
            all: overflow(transactions, legacy, v1)?,
            without_votes: overflow(transactions - votes, legacy - votes_legacy, v1 - votes_v1)?,
            quantiles_bytes: quantiles(sizes, transactions),
        });
    }
    Ok(ReplayResult {
        meta: sample.meta.clone(),
        transactions,
        by_category: shares(&sample.entries, |e| e.category)?,
        by_version: shares(&sample.entries, |e| e.version)?,
        by_signatures: shares(&sample.entries, |e| e.signatures)?,
        variants,
        trace,
    })
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::expect_used)]
    use super::*;
    use crate::tx::PkTransport;

    fn params() -> ParamSet {
        ParamSet::embedded().unwrap()
    }

    fn meta() -> SampleMeta {
        SampleMeta {
            rpc: "test".into(),
            epoch: 1,
            first_slot: 0,
            last_slot: 10,
            sampling: "fabricated".into(),
            blocks_requested: 1,
            blocks_read: 1,
            blocks_skipped: 0,
            collected: "2026-12-07".into(),
            collector_commit: "0".into(),
            rustc: "test".into(),
        }
    }

    fn entry(category: Category, signatures: u64, message_bytes: u64, count: u64) -> SampleEntry {
        SampleEntry {
            version: TxVersion::Legacy,
            category,
            signatures,
            message_bytes,
            count,
        }
    }

    fn sig(scheme: &str, pk: PkTransport) -> Vec<SigComponent> {
        vec![SigComponent {
            scheme: scheme.into(),
            pk,
        }]
    }

    /// 3 simple transfers, 1 vote, 1 two-signer transaction with a long
    /// message. Sizes with Ed25519: 215, 215, 215, 1+64+300 = 365,
    /// 1+128+1000 = 1129.
    fn sample() -> ReplaySample {
        ReplaySample {
            format: SAMPLE_FORMAT,
            meta: meta(),
            entries: vec![
                entry(Category::Transfer, 1, 150, 3),
                entry(Category::Vote, 1, 300, 1),
                entry(Category::Other, 2, 1000, 1),
            ],
        }
    }

    fn run(variants: Vec<Vec<SigComponent>>) -> ReplayResult {
        replay(
            &params(),
            &ReplayInput {
                sample: sample(),
                variants,
            },
        )
        .unwrap()
    }

    #[test]
    fn ed25519_gives_back_the_observed_sizes() {
        let r = run(vec![sig("ed25519", PkTransport::Carried)]);
        let v = &r.variants[0];
        assert_eq!(r.transactions, 5);
        assert_eq!(v.all.over_legacy, 0);
        assert_eq!(v.quantiles_bytes[0], 215);
        assert_eq!(v.quantiles_bytes[50], 215);
        assert_eq!(v.quantiles_bytes[70], 365);
        assert_eq!(v.quantiles_bytes[100], 1129);
    }

    #[test]
    fn hand_computed_falcon_and_ml_dsa() {
        // Falcon-512, key carried: 666 + 897 = 1563 per signer.
        //   transfer 1 + 1563 + 150 = 1714 > 1232 (×3); vote 2164 > 1232;
        //   two signers 1 + 3126 + 1000 = 4127 > 4096.
        // ML-DSA-44, key registered: 2420 per signer.
        //   transfer 2571, vote 2721, two signers 5841 > 4096.
        let r = run(vec![
            sig("falcon-512", PkTransport::Carried),
            sig("ml-dsa-44", PkTransport::Registered),
        ]);
        let f = &r.variants[0];
        assert_eq!((f.all.over_legacy, f.all.over_v1), (5, 1));
        assert_eq!(f.all.over_legacy_permyriad, 10_000);
        assert_eq!(f.all.over_v1_permyriad, 2_000);
        assert_eq!(f.quantiles_bytes[100], 4127);
        // Without the vote: 4 transactions, all above 1232, one above 4096.
        assert_eq!(
            (
                f.without_votes.transactions,
                f.without_votes.over_legacy,
                f.without_votes.over_v1
            ),
            (4, 4, 1)
        );
        assert_eq!(f.without_votes.over_v1_permyriad, 2_500);
        let m = &r.variants[1];
        assert_eq!((m.all.over_legacy, m.all.over_v1), (5, 1));
        assert_eq!(m.quantiles_bytes[0], 2571);
    }

    #[test]
    fn v1_transactions_have_no_count_prefix() {
        // 2451-byte v1 transaction seen on mainnet (epoch 1107): one
        // signature in the last 64 bytes, so a 2387-byte message.
        let mut s = sample();
        s.entries = vec![SampleEntry {
            version: TxVersion::V1,
            category: Category::Other,
            signatures: 1,
            message_bytes: 2387,
            count: 1,
        }];
        let r = replay(
            &params(),
            &ReplayInput {
                sample: s,
                variants: vec![sig("ed25519", PkTransport::Carried)],
            },
        )
        .unwrap();
        assert_eq!(r.variants[0].quantiles_bytes[100], 2451);
        assert_eq!(r.variants[0].all.over_legacy, 1);
        assert_eq!(r.variants[0].all.over_v1, 0);
    }

    #[test]
    fn observed_distribution_is_reported() {
        let r = run(vec![sig("ed25519", PkTransport::Carried)]);
        let cats: Vec<_> = r
            .by_category
            .iter()
            .map(|s| (s.value, s.transactions))
            .collect();
        assert_eq!(
            cats,
            vec![
                (Category::Vote, 1),
                (Category::Transfer, 3),
                (Category::Other, 1)
            ]
        );
        let shares: Vec<_> = r.by_category.iter().map(|s| s.permyriad).collect();
        assert_eq!(shares, vec![2_000, 6_000, 2_000]);
        let sigs: Vec<_> = r
            .by_signatures
            .iter()
            .map(|s| (s.value, s.transactions))
            .collect();
        assert_eq!(sigs, vec![(1, 4), (2, 1)]);
        assert_eq!(r.by_version.len(), 1);
    }

    #[test]
    fn the_trace_follows_the_parameters() {
        let r = run(vec![sig("falcon-512", PkTransport::Carried)]);
        let ids: Vec<_> = r.trace.params.iter().map(|p| p.id.as_str()).collect();
        assert!(
            ids.iter().any(|id| id.ends_with("falcon-512.sig_bytes")),
            "{ids:?}"
        );
        assert!(
            ids.iter().any(|id| id.ends_with("legacy_tx_bytes")),
            "{ids:?}"
        );
    }

    #[test]
    fn bad_samples_are_typed_errors() {
        let p = params();
        let mut s = sample();
        s.format = 2;
        let bad = |sample| {
            replay(
                &p,
                &ReplayInput {
                    sample,
                    variants: vec![sig("ed25519", PkTransport::Carried)],
                },
            )
        };
        assert!(matches!(bad(s), Err(Error::InvalidInput(_))));
        let mut s = sample();
        s.entries[0].signatures = 0;
        assert!(matches!(bad(s), Err(Error::InvalidInput(_))));
        let mut s = sample();
        s.entries.clear();
        assert!(matches!(bad(s), Err(Error::InvalidInput(_))));
        let none = replay(
            &p,
            &ReplayInput {
                sample: sample(),
                variants: vec![],
            },
        );
        assert!(matches!(none, Err(Error::InvalidInput(_))));
    }

    #[test]
    fn quantiles_on_a_weighted_list() {
        // 99 small, 1 large: the 99th percentile is still small.
        let q = quantiles(vec![(500, 1), (100, 99)], 100);
        assert_eq!(q.len(), 101);
        assert_eq!((q[0], q[99], q[100]), (100, 100, 500));
    }
}
