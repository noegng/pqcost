//! Account migration cost (PRD §7, FR-07).
//!
//! Each account publishes a migration proof plus its new post-quantum public
//! key. The payload does not fit in one transaction, so it is split across
//! chunk transactions: each carries a fixed part (count prefix, signature
//! section of the payer, message header) and up to `limit − fixed` payload
//! bytes. The plan is computed for both transaction limits (1232 and 4096 o)
//! to show what the larger format changes.

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::math::{PERMILLE, mul, to_u64};
use crate::params::ParamSet;
use crate::provenance::Trace;
use crate::tx::{SigComponent, TxInput, tx_size};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MigrationInput {
    /// Migration proof construction (`params/solana.toml`, `migration.proof`).
    pub proof: String,
    /// Post-quantum scheme whose public key is bound to the account.
    pub target_scheme: String,
    /// Signature(s) of the payer of each chunk transaction.
    pub chunk_signature: Vec<SigComponent>,
    /// Number of accounts to migrate (user input).
    pub accounts: u64,
    /// Network throughput, transactions per second.
    pub tps: u64,
    /// Share of the throughput reserved for migration, per mille.
    pub reserved_share_permille: u64,
}

/// How a payload is split under one transaction limit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ChunkPlan {
    pub limit_bytes: u64,
    /// Bytes of a chunk transaction that are not payload.
    pub fixed_bytes_per_tx: u64,
    /// Payload bytes per chunk transaction; 0 when nothing fits.
    pub capacity_bytes_per_tx: u64,
    /// `false` when the fixed part alone fills the limit: migration is
    /// impossible under this limit and the fields below are `None`.
    pub feasible: bool,
    pub txs_per_account: Option<u64>,
    pub bytes_per_account: Option<u64>,
    pub total_txs: Option<u64>,
    pub total_bytes: Option<u64>,
    /// One-off ledger growth, `total_bytes × storage_factor`.
    pub ledger_bytes: Option<u64>,
    /// Minimum duration at the reserved throughput, rounded up.
    pub duration_s: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ProofFits {
    pub legacy: bool,
    pub v1: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MigrationResult {
    pub proof: String,
    pub target_scheme: String,
    pub accounts: u64,
    /// `proof + π_target`: bytes each account must publish.
    pub payload_bytes_per_account: u64,
    /// Does one account's whole payload fit in a single transaction?
    pub proof_fits: ProofFits,
    pub legacy: ChunkPlan,
    pub v1: ChunkPlan,
    /// Proof generation time (user side), informative.
    pub prove_ns_per_account: Option<u64>,
    /// `None` while no verification time is published.
    pub verify_ns_per_account: Option<u64>,
    pub verify_core_ns_total: Option<u64>,
    /// `false` when the verification load is unknown.
    pub cpu_complete: bool,
    pub trace: Trace,
}

struct Context {
    payload: u128,
    fixed: u64,
    accounts: u128,
    tps: u128,
    share: u128,
    storage: u128,
}

fn plan(ctx: &Context, limit: u64) -> Result<ChunkPlan> {
    let mut out = ChunkPlan {
        limit_bytes: limit,
        fixed_bytes_per_tx: ctx.fixed,
        capacity_bytes_per_tx: limit.saturating_sub(ctx.fixed),
        feasible: false,
        txs_per_account: None,
        bytes_per_account: None,
        total_txs: None,
        total_bytes: None,
        ledger_bytes: None,
        duration_s: None,
    };
    if out.capacity_bytes_per_tx == 0 {
        return Ok(out);
    }
    let what = "migration plan";
    let txs = ctx.payload.div_ceil(u128::from(out.capacity_bytes_per_tx));
    let per_account = mul(what, &[txs, u128::from(ctx.fixed)])?
        .checked_add(ctx.payload)
        .ok_or(Error::Overflow(what))?;
    let total_txs = mul(what, &[ctx.accounts, txs])?;
    let total_bytes = mul(what, &[ctx.accounts, per_account])?;
    let ledger = mul(what, &[total_bytes, ctx.storage])?.div_ceil(PERMILLE);
    // Reserved rate is `tps × share / 1000` transactions per second.
    let duration = mul(what, &[total_txs, PERMILLE])?.div_ceil(mul(what, &[ctx.tps, ctx.share])?);
    out.feasible = true;
    out.txs_per_account = Some(to_u64(what, txs)?);
    out.bytes_per_account = Some(to_u64(what, per_account)?);
    out.total_txs = Some(to_u64(what, total_txs)?);
    out.total_bytes = Some(to_u64(what, total_bytes)?);
    out.ledger_bytes = Some(to_u64(what, ledger)?);
    out.duration_s = Some(to_u64(what, duration)?);
    Ok(out)
}

/// FR-07: cost of migrating `accounts` accounts with a given proof.
pub fn migration(params: &ParamSet, input: &MigrationInput) -> Result<MigrationResult> {
    if input.accounts == 0 {
        return Err(Error::InvalidInput(
            "at least one account must be migrated".into(),
        ));
    }
    if input.tps == 0 || input.reserved_share_permille == 0 {
        return Err(Error::InvalidInput(
            "the reserved throughput (tps × share) must be positive".into(),
        ));
    }
    if input.reserved_share_permille > 1000 {
        return Err(Error::InvalidInput(
            "a share cannot exceed 1000 per mille".into(),
        ));
    }
    let proof = params.migration_proof(&input.proof)?;
    let target = params.scheme(&input.target_scheme)?;
    if !target.post_quantum {
        return Err(Error::InvalidInput(format!(
            "target scheme `{}` is not post-quantum",
            target.id
        )));
    }
    let mut trace = Trace::default();
    let payload =
        u128::from(trace.using(&proof.proof_bytes)) + u128::from(trace.using(&target.pk_bytes));
    let chunk = tx_size(
        params,
        &TxInput {
            version: Default::default(),
            signers: 1,
            message_bytes: Some(trace.using(&params.solana.migration.chunk_message_bytes)),
            signature: input.chunk_signature.clone(),
        },
    )?;
    trace.merge(&chunk.trace);
    let ctx = Context {
        payload,
        fixed: chunk.total_bytes,
        accounts: u128::from(input.accounts),
        tps: u128::from(input.tps),
        share: u128::from(input.reserved_share_permille),
        storage: u128::from(trace.using(&params.solana.storage_factor_permille)),
    };
    let legacy = plan(&ctx, chunk.legacy.limit_bytes)?;
    let v1 = plan(&ctx, chunk.v1.limit_bytes)?;
    let prove = proof.prove_ns.as_ref().map(|p| trace.using(p));
    let verify = proof.verify_ns.as_ref().map(|p| trace.using(p));
    let verify_total = verify
        .map(|ns| {
            to_u64(
                "migration verification load",
                mul(
                    "migration verification load",
                    &[ctx.accounts, u128::from(ns)],
                )?,
            )
        })
        .transpose()?;
    Ok(MigrationResult {
        proof: proof.id.clone(),
        target_scheme: target.id.clone(),
        accounts: input.accounts,
        payload_bytes_per_account: to_u64("migration payload", payload)?,
        proof_fits: ProofFits {
            legacy: legacy.txs_per_account == Some(1),
            v1: v1.txs_per_account == Some(1),
        },
        legacy,
        v1,
        prove_ns_per_account: prove,
        verify_ns_per_account: verify,
        verify_core_ns_total: verify_total,
        cpu_complete: verify.is_some(),
        trace,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tx::PkTransport;

    fn params() -> ParamSet {
        ParamSet::embedded().unwrap()
    }

    fn input(target: &str, payer: &str) -> MigrationInput {
        MigrationInput {
            proof: "anza-seed-proof".into(),
            target_scheme: target.into(),
            chunk_signature: vec![SigComponent {
                scheme: payer.into(),
                pk: PkTransport::Carried,
            }],
            accounts: 1000,
            tps: 3000,
            reserved_share_permille: 100,
        }
    }

    #[test]
    fn the_anza_proof_needs_many_transactions() {
        let r = migration(&params(), &input("falcon-512", "ed25519")).unwrap();
        assert!(!r.proof_fits.legacy && !r.proof_fits.v1);
        assert_eq!(r.v1.txs_per_account, Some(104));
        assert_eq!(r.legacy.txs_per_account, Some(395));
    }

    #[test]
    fn verification_time_is_the_published_one() {
        let r = migration(&params(), &input("falcon-512", "ed25519")).unwrap();
        // 13 ms from the merged Anza PR; the 55 ms figure is the proving
        // time, reported apart.
        assert_eq!(r.verify_ns_per_account, Some(13_000_000));
        assert_eq!(r.verify_core_ns_total, Some(r.accounts * 13_000_000));
        assert!(r.cpu_complete);
        assert_eq!(r.prove_ns_per_account, Some(55_000_000));
    }

    #[test]
    fn verification_time_is_not_invented() {
        let mut p = params();
        for proof in p.solana.migration.proofs.values_mut() {
            proof.verify_ns = None;
        }
        let r = migration(&p, &input("falcon-512", "ed25519")).unwrap();
        assert_eq!(r.verify_ns_per_account, None);
        assert_eq!(r.verify_core_ns_total, None);
        assert!(!r.cpu_complete);
    }

    #[test]
    fn trace_carries_the_assumptions() {
        let r = migration(&params(), &input("falcon-512", "ed25519")).unwrap();
        let ids: Vec<_> = r.trace.params.iter().map(|p| p.id.as_str()).collect();
        for id in [
            "solana.migration.proof.anza-seed-proof.proof_bytes",
            "solana.migration.chunk_message_bytes",
            "schemes.falcon-512.pk_bytes",
            "solana.limits.v1_tx_bytes",
            "solana.storage.storage_factor_permille",
        ] {
            assert!(ids.contains(&id), "{id} missing from trace");
        }
        assert!(r.trace.to_verify);
        assert_eq!(
            r.trace.weakest,
            Some(crate::provenance::Provenance::Assumption)
        );
    }

    #[test]
    fn heavy_payer_signature_makes_legacy_infeasible() {
        let r = migration(&params(), &input("ml-dsa-44", "ml-dsa-44")).unwrap();
        assert!(!r.legacy.feasible);
        assert_eq!(r.legacy.txs_per_account, None);
        assert!(r.v1.feasible);
    }

    #[test]
    fn bad_inputs_are_refused() {
        let p = params();
        let mut i = input("falcon-512", "ed25519");
        i.accounts = 0;
        assert!(migration(&p, &i).is_err());
        let mut i = input("falcon-512", "ed25519");
        i.reserved_share_permille = 0;
        assert!(migration(&p, &i).is_err());
        let mut i = input("falcon-512", "ed25519");
        i.reserved_share_permille = 1001;
        assert!(migration(&p, &i).is_err());
        assert!(migration(&p, &input("ed25519", "ed25519")).is_err());
        let mut i = input("falcon-512", "ed25519");
        i.proof = "nope".into();
        assert!(matches!(migration(&p, &i), Err(Error::UnknownProof(_))));
        let mut i = input("falcon-512", "ed25519");
        i.accounts = u64::MAX;
        i.tps = u64::MAX;
        assert!(matches!(migration(&p, &i), Err(Error::Overflow(_))));
    }
}
