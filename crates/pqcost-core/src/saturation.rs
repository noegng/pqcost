//! Saturation frontier (PRD §7, FR-04): the highest TPS that keeps network,
//! disk and CPU within the validator's hardware, each constraint reported
//! separately.
//!
//! Every constraint is linear in `T`: `T × cost ≤ budget`, compared in
//! integers after cross-multiplying the per-mille factors.

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::math::{BITS_PER_BYTE, NS_PER_SECOND, PERMILLE, SECONDS_PER_DAY, mul};
use crate::params::ParamSet;
use crate::provenance::Trace;
use crate::tx::{SigComponent, TxResult, verify_ns_per_signer};

/// Hardware profile from `params/hardware.toml`, with optional user overrides.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HardwareSpec {
    pub profile: String,
    #[serde(default)]
    pub cores: Option<u64>,
    #[serde(default)]
    pub link_bps: Option<u64>,
    #[serde(default)]
    pub ledger_disk_bytes: Option<u64>,
}

/// Resolved hardware. Overridden values are user inputs and leave the trace.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Hardware {
    pub cores: u64,
    pub cpu_share_permille: u64,
    pub link_bps: u64,
    pub link_share_permille: u64,
    pub ledger_disk_bytes: u64,
    pub trace: Trace,
}

pub fn resolve_hardware(params: &ParamSet, spec: &HardwareSpec) -> Result<Hardware> {
    let profile = params.profile(&spec.profile)?;
    let mut trace = Trace::default();
    Ok(Hardware {
        cores: match spec.cores {
            Some(v) => v,
            None => trace.using(&profile.cores),
        },
        cpu_share_permille: trace.using(&profile.cpu_share_permille),
        link_bps: match spec.link_bps {
            Some(v) => v,
            None => trace.using(&profile.link_bps),
        },
        link_share_permille: trace.using(&profile.link_share_permille),
        ledger_disk_bytes: match spec.ledger_disk_bytes {
            Some(v) => v,
            None => trace.using(&profile.ledger_disk_bytes),
        },
        trace,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Bound {
    /// Highest TPS satisfying the constraint.
    Limit { max_tps: u64 },
    /// The constraint never binds (e.g. zero retention days).
    Unbounded,
    /// A needed figure has no labelled value (e.g. verification time).
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Constraint {
    Network,
    Disk,
    Cpu,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Saturation {
    pub network: Bound,
    pub disk: Bound,
    pub cpu: Bound,
    /// `T*`: minimum over the known constraints. `None` if none binds.
    pub max_tps: Option<u64>,
    pub limiting: Option<Constraint>,
    /// `true` when a constraint is `Unknown`: `max_tps` is then only an
    /// upper bound.
    pub incomplete: bool,
    pub hardware: Hardware,
    pub trace: Trace,
}

fn bound(cost_per_tps: u128, budget: u128) -> Bound {
    match budget.checked_div(cost_per_tps) {
        None => Bound::Unbounded,
        Some(t) => Bound::Limit {
            max_tps: u64::try_from(t).unwrap_or(u64::MAX),
        },
    }
}

/// FR-04: saturation frontier and limiting factor.
pub fn saturation(
    params: &ParamSet,
    tx: &TxResult,
    components: &[SigComponent],
    retention_days: u64,
    hardware: Hardware,
) -> Result<Saturation> {
    let mut trace = tx.trace.clone();
    trace.merge(&hardware.trace);
    let so = &params.solana;
    let what = "saturation frontier";
    let tx_bytes = u128::from(tx.total_bytes);

    // T × tx × 8 × fanout × coding ≤ link × share × 1000   (per-mille ×3)
    let fanout = u128::from(trace.using(&so.fanout_factor_permille));
    let coding = u128::from(trace.using(&so.coding_overhead_permille));
    let network = bound(
        mul(what, &[tx_bytes, BITS_PER_BYTE, fanout, coding])?,
        mul(
            what,
            &[
                u128::from(hardware.link_bps),
                u128::from(hardware.link_share_permille),
                PERMILLE,
            ],
        )?,
    );

    // T × 86 400 × D × tx × storage ≤ disk × 1000
    let storage = u128::from(trace.using(&so.storage_factor_permille));
    let disk = bound(
        mul(
            what,
            &[
                SECONDS_PER_DAY,
                u128::from(retention_days),
                tx_bytes,
                storage,
            ],
        )?,
        mul(what, &[u128::from(hardware.ledger_disk_bytes), PERMILLE])?,
    );

    // T × s × t_verify × 1000 ≤ cores × share × 1e9
    let cpu = match verify_ns_per_signer(params, components, &mut trace)? {
        None => Bound::Unknown,
        Some(ns) => bound(
            mul(what, &[u128::from(tx.signers), u128::from(ns), PERMILLE])?,
            mul(
                what,
                &[
                    u128::from(hardware.cores),
                    u128::from(hardware.cpu_share_permille),
                    NS_PER_SECOND,
                ],
            )?,
        ),
    };

    let mut best: Option<(u64, Constraint)> = None;
    for (b, c) in [
        (network, Constraint::Network),
        (disk, Constraint::Disk),
        (cpu, Constraint::Cpu),
    ] {
        if let Bound::Limit { max_tps } = b
            && best.is_none_or(|(t, _)| max_tps < t)
        {
            best = Some((max_tps, c));
        }
    }
    Ok(Saturation {
        network,
        disk,
        cpu,
        max_tps: best.map(|(t, _)| t),
        limiting: best.map(|(_, c)| c),
        incomplete: cpu == Bound::Unknown,
        hardware,
        trace,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tx::{PkTransport, TxInput, tx_size};

    fn run(scheme: &str, days: u64, spec: HardwareSpec) -> Saturation {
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
        let hw = resolve_hardware(&p, &spec).unwrap();
        saturation(&p, &tx, &input.signature, days, hw).unwrap()
    }

    fn reference() -> HardwareSpec {
        HardwareSpec {
            profile: "reference".into(),
            cores: None,
            link_bps: None,
            ledger_disk_bytes: None,
        }
    }

    #[test]
    fn ed25519_reference_frontier() {
        let s = run("ed25519", 2, reference());
        // network: 5e14 / (215 × 8 × 1000 × 2000) ; disk: 1e15 / (86400 × 2 × 215 × 1000)
        // cpu: 12 × 250 × 1e9 / (40000 × 1000)
        assert_eq!(s.network, Bound::Limit { max_tps: 145_348 });
        assert_eq!(s.disk, Bound::Limit { max_tps: 26_916 });
        assert_eq!(s.cpu, Bound::Limit { max_tps: 75_000 });
        assert_eq!(s.max_tps, Some(26_916));
        assert_eq!(s.limiting, Some(Constraint::Disk));
        assert!(!s.incomplete);
    }

    #[test]
    fn falcon_reference_frontier() {
        let s = run("falcon-512", 2, reference());
        assert_eq!(s.network, Bound::Limit { max_tps: 18_232 });
        assert_eq!(s.disk, Bound::Limit { max_tps: 3_376 });
        assert_eq!(s.cpu, Bound::Limit { max_tps: 300_000 });
        assert_eq!(s.limiting, Some(Constraint::Disk));
    }

    #[test]
    fn zero_retention_removes_the_disk_constraint() {
        let s = run("ed25519", 0, reference());
        assert_eq!(s.disk, Bound::Unbounded);
        assert_eq!(s.limiting, Some(Constraint::Cpu));
    }

    #[test]
    fn unknown_verify_time_is_flagged() {
        let s = run("ml-dsa-87", 2, reference());
        assert_eq!(s.cpu, Bound::Unknown);
        assert!(s.incomplete);
        assert!(s.max_tps.is_some());
    }

    #[test]
    fn overrides_are_inputs_not_params() {
        let mut spec = reference();
        spec.cores = Some(1);
        let s = run("ed25519", 0, spec);
        assert_eq!(s.cpu, Bound::Limit { max_tps: 6_250 });
        assert!(
            !s.hardware
                .trace
                .params
                .iter()
                .any(|p| p.id.ends_with(".cores"))
        );
    }
}
