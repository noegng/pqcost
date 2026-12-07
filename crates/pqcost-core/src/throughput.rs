//! Bandwidth, ledger growth and verification load (PRD §7, FR-02).
//!
//! All loads are rounded up to the next integer unit.

use serde::Serialize;

use crate::error::Result;
use crate::math::{BITS_PER_BYTE, NS_PER_SECOND, PERMILLE, SECONDS_PER_DAY, mul, to_u64};
use crate::params::ParamSet;
use crate::provenance::Trace;
use crate::tx::{SigComponent, TxResult, verify_ns_per_signer};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Bandwidth {
    /// `T × s × (σ + π_carried) × fanout × coding`, bytes per second.
    pub auth_bytes_per_s: u64,
    /// Same for whole transactions, bytes per second.
    pub tx_bytes_per_s: u64,
    pub tx_bits_per_s: u64,
    pub trace: Trace,
}

/// Incoming bandwidth at `tps` transactions per second.
pub fn bandwidth(params: &ParamSet, tps: u64, tx: &TxResult) -> Result<Bandwidth> {
    let mut trace = tx.trace.clone();
    let fanout = u128::from(trace.using(&params.solana.fanout_factor_permille));
    let coding = u128::from(trace.using(&params.solana.coding_overhead_permille));
    let what = "bandwidth";
    let scaled = |bytes: u64| -> Result<u128> {
        Ok(
            mul(what, &[u128::from(tps), u128::from(bytes), fanout, coding])?
                .div_ceil(PERMILLE * PERMILLE),
        )
    };
    let bits = mul(
        what,
        &[
            u128::from(tps),
            u128::from(tx.total_bytes),
            BITS_PER_BYTE,
            fanout,
            coding,
        ],
    )?
    .div_ceil(PERMILLE * PERMILLE);
    Ok(Bandwidth {
        auth_bytes_per_s: to_u64(what, scaled(tx.auth_bytes)?)?,
        tx_bytes_per_s: to_u64(what, scaled(tx.total_bytes)?)?,
        tx_bits_per_s: to_u64(what, bits)?,
        trace,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Ledger {
    pub retention_days: u64,
    /// `T × 86 400 × D × tx × storage_factor`.
    pub bytes: u64,
    pub bytes_per_day: u64,
    pub trace: Trace,
}

/// Ledger size over `retention_days` days.
pub fn ledger(params: &ParamSet, tps: u64, retention_days: u64, tx: &TxResult) -> Result<Ledger> {
    let mut trace = tx.trace.clone();
    let factor = u128::from(trace.using(&params.solana.storage_factor_permille));
    let what = "ledger size";
    let per_day = mul(
        what,
        &[
            u128::from(tps),
            SECONDS_PER_DAY,
            u128::from(tx.total_bytes),
            factor,
        ],
    )?;
    let total = mul(what, &[per_day, u128::from(retention_days)])?;
    Ok(Ledger {
        retention_days,
        bytes: to_u64(what, total.div_ceil(PERMILLE))?,
        bytes_per_day: to_u64(what, per_day.div_ceil(PERMILLE))?,
        trace,
    })
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Cpu {
    /// `None` when a scheme has no labelled verification time: the model
    /// refuses to invent one.
    pub verify_ns_per_tx: Option<u64>,
    /// `T × s × t_verify`: nanoseconds of core time per second.
    pub core_ns_per_s: Option<u64>,
    /// Display ratio: cores kept fully busy by signature verification.
    pub cores_busy: Option<f64>,
    pub trace: Trace,
}

/// Signature verification load at `tps`.
pub fn cpu(params: &ParamSet, tps: u64, signers: u64, components: &[SigComponent]) -> Result<Cpu> {
    let mut trace = Trace::default();
    let what = "verification load";
    let per_signer = verify_ns_per_signer(params, components, &mut trace)?;
    let (per_tx, load) = match per_signer {
        None => (None, None),
        Some(ns) => {
            let per_tx = mul(what, &[u128::from(signers), u128::from(ns)])?;
            let load = mul(what, &[u128::from(tps), per_tx])?;
            (Some(to_u64(what, per_tx)?), Some(to_u64(what, load)?))
        }
    };
    Ok(Cpu {
        verify_ns_per_tx: per_tx,
        core_ns_per_s: load,
        cores_busy: load.map(|l| l as f64 / NS_PER_SECOND as f64),
        trace,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tx::{PkTransport, TxInput, tx_size};

    fn setup(scheme: &str) -> (ParamSet, TxInput, TxResult) {
        let p = ParamSet::embedded().unwrap();
        let input = TxInput {
            version: Default::default(),
            signers: 1,
            message_bytes: None,
            signature: vec![SigComponent {
                scheme: scheme.into(),
                pk: PkTransport::Carried,
            }],
        };
        let tx = tx_size(&p, &input).unwrap();
        (p, input, tx)
    }

    #[test]
    fn ed25519_reference_loads() {
        let (p, input, tx) = setup("ed25519");
        let bw = bandwidth(&p, 3000, &tx).unwrap();
        // 3000 × 64 × 1.0 × 2.0 and 3000 × 215 × 2.0
        assert_eq!(bw.auth_bytes_per_s, 384_000);
        assert_eq!(bw.tx_bytes_per_s, 1_290_000);
        assert_eq!(bw.tx_bits_per_s, 10_320_000);
        let l = ledger(&p, 3000, 2, &tx).unwrap();
        assert_eq!(l.bytes, 111_456_000_000);
        assert_eq!(l.bytes_per_day, 55_728_000_000);
        let c = cpu(&p, 3000, 1, &input.signature).unwrap();
        assert_eq!(c.core_ns_per_s, Some(120_000_000));
        assert_eq!(c.cores_busy, Some(0.12));
    }

    #[test]
    fn falcon_ledger_and_cpu() {
        let (p, input, tx) = setup("falcon-512");
        assert_eq!(ledger(&p, 3000, 2, &tx).unwrap().bytes, 888_537_600_000);
        let c = cpu(&p, 3000, 1, &input.signature).unwrap();
        assert_eq!(c.verify_ns_per_tx, Some(10_000));
    }

    #[test]
    fn unknown_verify_time_gives_no_cpu_figure() {
        let (p, input, _) = setup("slh-dsa-128s");
        let c = cpu(&p, 3000, 1, &input.signature).unwrap();
        assert_eq!(c.core_ns_per_s, None);
        assert_eq!(c.cores_busy, None);
    }

    #[test]
    fn derived_values_inherit_assumptions() {
        let (p, _, tx) = setup("ed25519");
        let bw = bandwidth(&p, 1, &tx).unwrap();
        assert!(bw.trace.to_verify);
        assert_eq!(
            bw.trace.weakest,
            Some(crate::provenance::Provenance::Assumption)
        );
    }
}
