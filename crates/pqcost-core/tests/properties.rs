#![allow(clippy::unwrap_used, clippy::expect_used)]
//! Property tests of the model (PRD §9.1 acceptance): monotonicity in TPS,
//! in `n` and in signature size, and consistency of the saturation frontier
//! with the load functions.

use proptest::prelude::*;

use pqcost_core::ParamSet;
use pqcost_core::qc::{BlsEncoding, QcSpec, qc_size};
use pqcost_core::saturation::{Bound, Constraint, HardwareSpec, resolve_hardware, saturation};
use pqcost_core::throughput::{bandwidth, cpu, ledger};
use pqcost_core::tx::{PkTransport, SigComponent, TxInput, tx_size};

const SCHEMES: [&str; 7] = [
    "ed25519",
    "falcon-512",
    "falcon-1024",
    "ml-dsa-44",
    "ml-dsa-65",
    "ml-dsa-87",
    "slh-dsa-128s",
];
/// Schemes with a labelled verification time.
const TIMED: [&str; 3] = ["ed25519", "falcon-512", "ml-dsa-44"];

fn params() -> ParamSet {
    ParamSet::embedded().unwrap()
}

fn input(scheme: &str, signers: u64, message: u64, carried: bool) -> TxInput {
    TxInput {
        version: Default::default(),
        signers,
        message_bytes: Some(message),
        signature: vec![SigComponent {
            scheme: scheme.into(),
            pk: if carried {
                PkTransport::Carried
            } else {
                PkTransport::Registered
            },
        }],
    }
}

fn qc_specs() -> Vec<QcSpec> {
    let p = params();
    let mut specs = vec![
        QcSpec::Bls {
            encoding: BlsEncoding::Compressed,
        },
        QcSpec::Bls {
            encoding: BlsEncoding::Uncompressed,
        },
    ];
    for s in SCHEMES {
        specs.push(QcSpec::Individual { scheme: s.into() });
        specs.push(QcSpec::Certificateless { scheme: s.into() });
    }
    for (id, a) in &p.consensus.aggregations {
        specs.push(match a.family {
            pqcost_core::params::AggFamily::Proof => QcSpec::Proof {
                construction: id.clone(),
            },
            pqcost_core::params::AggFamily::SyncLatticeMultisig => QcSpec::SyncLatticeMultisig {
                construction: id.clone(),
            },
        });
    }
    specs
}

proptest! {
    #[test]
    fn tx_size_grows_with_signers_and_message(
        scheme in prop::sample::select(&SCHEMES[..]),
        signers in 1u64..64,
        message in 0u64..10_000,
        carried: bool,
    ) {
        let p = params();
        let base = tx_size(&p, &input(scheme, signers, message, carried)).unwrap();
        let more_signers = tx_size(&p, &input(scheme, signers + 1, message, carried)).unwrap();
        let more_message = tx_size(&p, &input(scheme, signers, message + 1, carried)).unwrap();
        prop_assert!(more_signers.total_bytes > base.total_bytes);
        prop_assert_eq!(more_message.total_bytes, base.total_bytes + 1);
        // Carrying the key never shrinks the transaction.
        let registered = tx_size(&p, &input(scheme, signers, message, false)).unwrap();
        prop_assert!(registered.total_bytes <= base.total_bytes);
        // The limit verdicts agree with the size.
        prop_assert_eq!(base.legacy.fits, base.total_bytes <= 1232);
        prop_assert_eq!(base.v1.fits, base.total_bytes <= 4096);
    }

    #[test]
    fn everything_grows_with_signature_size(
        a in prop::sample::select(&SCHEMES[..]),
        b in prop::sample::select(&SCHEMES[..]),
        signers in 1u64..16,
        tps in 0u64..100_000,
        days in 0u64..366,
        n in 1u64..2_000_000,
    ) {
        let p = params();
        let weight = |s: &str| {
            let s = p.scheme(s).unwrap();
            (s.sig_bytes.value, s.sig_bytes.value + if s.address_is_pubkey { 0 } else { s.pk_bytes.value })
        };
        let ((sig_a, auth_a), (sig_b, auth_b)) = (weight(a), weight(b));
        if auth_a <= auth_b {
            let ta = tx_size(&p, &input(a, signers, 150, true)).unwrap();
            let tb = tx_size(&p, &input(b, signers, 150, true)).unwrap();
            prop_assert!(ta.total_bytes <= tb.total_bytes);
            prop_assert!(
                bandwidth(&p, tps, &ta).unwrap().tx_bytes_per_s
                    <= bandwidth(&p, tps, &tb).unwrap().tx_bytes_per_s
            );
            prop_assert!(
                ledger(&p, tps, days, &ta).unwrap().bytes <= ledger(&p, tps, days, &tb).unwrap().bytes
            );
        }
        if sig_a <= sig_b {
            let qc = |s: &str| qc_size(&p, &QcSpec::Individual { scheme: s.into() }, n).unwrap();
            prop_assert!(qc(a).total_bytes <= qc(b).total_bytes);
        }
    }

    #[test]
    fn loads_grow_with_tps(
        scheme in prop::sample::select(&SCHEMES[..]),
        signers in 1u64..16,
        tps in 0u64..100_000,
        delta in 1u64..100_000,
        days in 1u64..366,
    ) {
        let p = params();
        let i = input(scheme, signers, 150, true);
        let tx = tx_size(&p, &i).unwrap();
        let (lo, hi) = (tps, tps + delta);
        prop_assert!(
            bandwidth(&p, lo, &tx).unwrap().tx_bits_per_s < bandwidth(&p, hi, &tx).unwrap().tx_bits_per_s
        );
        prop_assert!(
            bandwidth(&p, lo, &tx).unwrap().auth_bytes_per_s
                < bandwidth(&p, hi, &tx).unwrap().auth_bytes_per_s
        );
        prop_assert!(ledger(&p, lo, days, &tx).unwrap().bytes < ledger(&p, hi, days, &tx).unwrap().bytes);
        let (c_lo, c_hi) = (
            cpu(&p, lo, signers, &i.signature).unwrap().core_ns_per_s,
            cpu(&p, hi, signers, &i.signature).unwrap().core_ns_per_s,
        );
        prop_assert_eq!(c_lo.is_some(), c_hi.is_some());
        if let (Some(a), Some(b)) = (c_lo, c_hi) {
            prop_assert!(a < b);
        }
    }

    #[test]
    fn qc_never_shrinks_with_validators(n in 1u64..3_000_000, delta in 1u64..100_000) {
        let p = params();
        for spec in qc_specs() {
            let a = qc_size(&p, &spec, n).unwrap();
            let b = qc_size(&p, &spec, n + delta).unwrap();
            prop_assert!(a.total_bytes <= b.total_bytes, "{:?}", spec);
            prop_assert!(a.quorum <= b.quorum);
            prop_assert!(a.quorum <= n && 3 * a.quorum > 2 * n);
        }
    }

    #[test]
    fn frontier_is_the_last_tps_that_fits(
        scheme in prop::sample::select(&TIMED[..]),
        signers in 1u64..8,
        days in 1u64..3650,
        cores in 1u64..256,
        half_link in 1u64..50_000_000_000,
        disk in 1_000_000u64..100_000_000_000_000,
    ) {
        let p = params();
        let i = input(scheme, signers, 150, true);
        let tx = tx_size(&p, &i).unwrap();
        let spec = HardwareSpec {
            profile: "reference".into(),
            cores: Some(cores),
            link_bps: Some(half_link * 2),
            ledger_disk_bytes: Some(disk),
        };
        let hw = resolve_hardware(&p, &spec).unwrap();
        let s = saturation(&p, &tx, &i.signature, days, hw.clone()).unwrap();

        // Capacities recomputed from the PRD formulas (exact integers here).
        let link_budget = hw.link_bps * hw.link_share_permille / 1000;
        let cpu_budget = hw.cores * hw.cpu_share_permille * 1_000_000;
        let fits = |c: Constraint, t: u64| match c {
            Constraint::Network => bandwidth(&p, t, &tx).unwrap().tx_bits_per_s <= link_budget,
            Constraint::Disk => ledger(&p, t, days, &tx).unwrap().bytes <= hw.ledger_disk_bytes,
            Constraint::Cpu => {
                cpu(&p, t, signers, &i.signature).unwrap().core_ns_per_s.unwrap() <= cpu_budget
            }
        };
        let t_star = s.max_tps.unwrap();
        for c in [Constraint::Network, Constraint::Disk, Constraint::Cpu] {
            prop_assert!(fits(c, t_star), "{:?} violated at T*", c);
        }
        prop_assert!(!fits(s.limiting.unwrap(), t_star + 1));
        for (b, c) in [(s.network, Constraint::Network), (s.disk, Constraint::Disk), (s.cpu, Constraint::Cpu)] {
            match b {
                Bound::Limit { max_tps } => {
                    prop_assert!(max_tps >= t_star);
                    prop_assert!(fits(c, max_tps) && !fits(c, max_tps + 1));
                }
                other => prop_assert!(false, "unexpected bound {:?}", other),
            }
        }
    }

    #[test]
    fn frontier_never_rises_with_signature_size(
        a in prop::sample::select(&SCHEMES[..]),
        b in prop::sample::select(&SCHEMES[..]),
        signers in 1u64..16,
        days in 1u64..3650,
        hybrid: bool,
    ) {
        let p = params();
        let weight = |s: &str| {
            let s = p.scheme(s).unwrap();
            s.sig_bytes.value + if s.address_is_pubkey { 0 } else { s.pk_bytes.value }
        };
        let bounds = |scheme: &str| {
            let mut i = input(scheme, signers, 150, true);
            if hybrid {
                // Same extra component on both sides: the order must hold.
                i.signature.push(SigComponent { scheme: "ed25519".into(), pk: PkTransport::Carried });
            }
            let tx = tx_size(&p, &i).unwrap();
            let hw = resolve_hardware(&p, &HardwareSpec {
                profile: "reference".into(), cores: None, link_bps: None, ledger_disk_bytes: None,
            }).unwrap();
            let s = saturation(&p, &tx, &i.signature, days, hw).unwrap();
            (s.network, s.disk)
        };
        if weight(a) <= weight(b) {
            let ((net_a, disk_a), (net_b, disk_b)) = (bounds(a), bounds(b));
            for (x, y) in [(net_a, net_b), (disk_a, disk_b)] {
                match (x, y) {
                    (Bound::Limit { max_tps: lighter }, Bound::Limit { max_tps: heavier }) => {
                        prop_assert!(lighter >= heavier)
                    }
                    other => prop_assert!(false, "unexpected bounds {:?}", other),
                }
            }
        }
    }

    #[test]
    fn extreme_inputs_never_panic(
        signers: u64, message: u64, tps: u64, days: u64, n: u64,
        scheme in prop::sample::select(&SCHEMES[..]),
    ) {
        let p = params();
        let i = TxInput { version: Default::default(), signers, message_bytes: Some(message), signature: vec![SigComponent { scheme: scheme.into(), pk: PkTransport::Carried }] };
        if let Ok(tx) = tx_size(&p, &i) {
            let _ = bandwidth(&p, tps, &tx);
            let _ = ledger(&p, tps, days, &tx);
            let hw = resolve_hardware(&p, &HardwareSpec { profile: "reference".into(), cores: None, link_bps: None, ledger_disk_bytes: None }).unwrap();
            let _ = saturation(&p, &tx, &i.signature, days, hw);
        }
        let _ = cpu(&p, tps, signers, &i.signature);
        for spec in qc_specs() {
            let _ = qc_size(&p, &spec, n);
        }
    }
}

// ---- account migration (FR-07) ---------------------------------------------

mod migration_props {
    use super::*;
    use pqcost_core::migration::{MigrationInput, migration};

    fn mig(target: &str, payer: &str, accounts: u64, share: u64) -> MigrationInput {
        MigrationInput {
            proof: "anza-seed-proof".into(),
            target_scheme: target.into(),
            chunk_signature: vec![SigComponent {
                scheme: payer.into(),
                pk: PkTransport::Carried,
            }],
            accounts,
            tps: 3000,
            reserved_share_permille: share,
        }
    }

    proptest! {
        #[test]
        fn txs_grow_with_proof_size(a in 1u64..2_000_000, b in 1u64..2_000_000) {
            let (small, large) = (a.min(b), a.max(b));
            let mut p = params();
            let i = mig("falcon-512", "ed25519", 1000, 100);
            let id = "anza-seed-proof";
            p.solana.migration.proofs.get_mut(id).unwrap().proof_bytes.value = small;
            let rs = migration(&p, &i).unwrap();
            p.solana.migration.proofs.get_mut(id).unwrap().proof_bytes.value = large;
            let rl = migration(&p, &i).unwrap();
            for (s, l) in [(&rs.legacy, &rl.legacy), (&rs.v1, &rl.v1)] {
                prop_assert!(s.txs_per_account <= l.txs_per_account);
                prop_assert!(s.bytes_per_account <= l.bytes_per_account);
            }
            // The larger limit never needs more transactions.
            prop_assert!(rl.v1.txs_per_account <= rl.legacy.txs_per_account);
        }

        #[test]
        fn duration_shrinks_with_reserved_share(
            a in 1u64..=1000,
            b in 1u64..=1000,
            accounts in 1u64..10_000_000,
            target in prop::sample::select(&["falcon-512", "falcon-1024", "ml-dsa-44"][..]),
        ) {
            let (low, high) = (a.min(b), a.max(b));
            let p = params();
            let rl = migration(&p, &mig(target, "ed25519", accounts, low)).unwrap();
            let rh = migration(&p, &mig(target, "ed25519", accounts, high)).unwrap();
            prop_assert!(rh.v1.duration_s <= rl.v1.duration_s);
            prop_assert_eq!(rh.v1.total_bytes, rl.v1.total_bytes);
        }
    }
}

mod replay {
    use super::*;
    use pqcost_core::replay::{
        Category, ReplayInput, ReplaySample, SAMPLE_FORMAT, SampleEntry, SampleMeta, TxVersion,
        replay,
    };

    fn sample(entries: Vec<(u64, u64, u64)>) -> ReplaySample {
        ReplaySample {
            format: SAMPLE_FORMAT,
            meta: SampleMeta {
                rpc: "prop".into(),
                epoch: 0,
                first_slot: 0,
                last_slot: 0,
                sampling: "generated".into(),
                blocks_requested: 1,
                blocks_read: 1,
                blocks_skipped: 0,
                collected: "2026-12-07".into(),
                collector_commit: "0".into(),
                rustc: "prop".into(),
            },
            entries: entries
                .into_iter()
                .map(|(signatures, message_bytes, count)| SampleEntry {
                    version: TxVersion::V0,
                    category: Category::Other,
                    signatures,
                    message_bytes,
                    count,
                })
                .collect(),
        }
    }

    proptest! {
        /// A larger signature never makes fewer transactions overflow, and
        /// the quantiles never shrink.
        #[test]
        fn bigger_signatures_never_fit_better(
            entries in proptest::collection::vec((1u64..8, 50u64..1200, 1u64..1000), 1..40),
        ) {
            let order = ["ed25519", "falcon-512", "ml-dsa-44", "ml-dsa-65", "ml-dsa-87"];
            let r = replay(&params(), &ReplayInput {
                sample: sample(entries),
                variants: order.iter().map(|s| vec![SigComponent { scheme: (*s).into(), pk: PkTransport::Registered }]).collect(),
            }).unwrap();
            for w in r.variants.windows(2) {
                prop_assert!(w[0].all.over_legacy <= w[1].all.over_legacy);
                prop_assert!(w[0].all.over_v1 <= w[1].all.over_v1);
                prop_assert!(w[0].quantiles_bytes.iter().zip(&w[1].quantiles_bytes).all(|(a, b)| a <= b));
            }
            for v in &r.variants {
                prop_assert!(v.quantiles_bytes.windows(2).all(|q| q[0] <= q[1]));
                prop_assert!(v.all.over_v1 <= v.all.over_legacy);
            }
        }
    }
}
