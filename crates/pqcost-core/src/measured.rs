//! Measurements of `pqbench` (`data/measured/*.json`, PRD §6.2) in the
//! model: FR-30 (values measured on our bench in place of the published
//! ones) and FR-31 (gap between model and measurement, parameter by
//! parameter).
//!
//! The core does no I/O: the caller passes the records. Only verification
//! times enter the model; sizes stay `spec` and are checked, never replaced.

use std::collections::BTreeMap;

use serde::{Deserialize, Deserializer, Serialize};

use crate::error::{Error, Result};
use crate::params::{ParamSet, VerifyCost};
use crate::provenance::{Param, Provenance, Status, Trace, Unit, is_iso_date};
use crate::tx::{PkTransport, SigComponent, verify_ns_per_signer};

/// One `data/measured/<date>-<scheme>.json`, reduced to what the model uses.
/// Unknown fields (method, peak memory…) are ignored.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MeasuredRecord {
    pub scheme: String,
    #[serde(default)]
    pub parameter_set: Option<String>,
    pub sizes: MeasuredSizes,
    pub timings_ns: Timings,
    pub library: Library,
    pub env: RunEnv,
    pub provenance: Provenance,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MeasuredSizes {
    pub pk: u64,
    pub sig: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Timings {
    pub verify: Estimate,
}

/// Criterion's median and 95 % interval, rounded to whole nanoseconds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Estimate {
    #[serde(deserialize_with = "whole_ns")]
    pub median: u64,
    #[serde(deserialize_with = "whole_ns_pair")]
    pub ci95: [u64; 2],
    #[serde(default)]
    pub samples: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Library {
    pub name: String,
    #[serde(default)]
    pub version: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RunEnv {
    pub cpu: String,
    pub os: String,
    #[serde(default)]
    pub arch: Option<String>,
    pub rustc: String,
    pub bench_commit: String,
    /// How the bench was compiled, e.g. `bench (cargo bench: release
    /// settings, opt-level 3)`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bench_profile: Option<String>,
    pub date: String,
}

fn round_ns(x: f64) -> std::result::Result<u64, String> {
    if !x.is_finite() || x < 0.0 || x > u64::MAX as f64 {
        return Err(format!("not a duration in nanoseconds: {x}"));
    }
    Ok(x.round() as u64)
}

fn whole_ns<'de, D: Deserializer<'de>>(d: D) -> std::result::Result<u64, D::Error> {
    round_ns(f64::deserialize(d)?).map_err(serde::de::Error::custom)
}

fn whole_ns_pair<'de, D: Deserializer<'de>>(d: D) -> std::result::Result<[u64; 2], D::Error> {
    let [a, b] = <[f64; 2]>::deserialize(d)?;
    Ok([
        round_ns(a).map_err(serde::de::Error::custom)?,
        round_ns(b).map_err(serde::de::Error::custom)?,
    ])
}

impl MeasuredRecord {
    /// Path of the file in the repository, as `pqbench` names it.
    pub fn source(&self) -> String {
        format!("data/measured/{}-{}.json", self.env.date, self.scheme)
    }

    fn library_label(&self) -> String {
        match &self.library.version {
            Some(v) => format!("{} {v}", self.library.name),
            None => self.library.name.clone(),
        }
    }

    /// A run on a dirty tree is not tied to a commit: its values stay
    /// `to_verify`.
    fn status(&self) -> Status {
        if self.env.bench_commit.ends_with("-dirty") {
            Status::ToVerify
        } else {
            Status::Verified
        }
    }

    /// A value of this run as a labelled parameter.
    fn param(&self, field: &str, value: u64, unit: Unit, note: String) -> Param {
        Param {
            id: format!("measured.{}.{field}", self.scheme),
            value,
            unit,
            provenance: Provenance::Measured,
            status: self.status(),
            source: Some(self.source()),
            retrieved: self.env.date.clone(),
            note: Some(note),
        }
    }

    /// The median verification time as a labelled parameter.
    pub fn verify_param(&self) -> Param {
        let e = &self.timings_ns.verify;
        self.param(
            "verify_ns",
            e.median,
            Unit::Nanoseconds,
            format!(
                "Médiane de {} échantillons, IC95 [{}, {}] ns ; {} ; {}, {} ; commit du banc {}.",
                e.samples,
                e.ci95[0],
                e.ci95[1],
                self.library_label(),
                self.env.cpu,
                self.env.os,
                self.env.bench_commit
            ),
        )
    }

    fn size_param(&self, field: &str, value: u64) -> Param {
        self.param(
            field,
            value,
            Unit::Bytes,
            format!("Taille produite par {}.", self.library_label()),
        )
    }
}

/// Checks a set of records: measured provenance, valid date, one record per
/// scheme, and a single run (same CPU and bench commit), so that ratios and
/// sums never mix machines.
fn check_run(records: &[MeasuredRecord]) -> Result<()> {
    let mut seen = BTreeMap::new();
    for r in records {
        let bad =
            |reason: String| Error::InvalidInput(format!("measured `{}`: {reason}", r.scheme));
        if r.provenance != Provenance::Measured {
            return Err(bad("provenance is not `measured`".into()));
        }
        if !is_iso_date(&r.env.date) {
            return Err(bad("`env.date` must be a YYYY-MM-DD date".into()));
        }
        let [lo, hi] = r.timings_ns.verify.ci95;
        if r.timings_ns.verify.median == 0 || lo > hi {
            return Err(bad("verification median or interval is invalid".into()));
        }
        if seen.insert(r.scheme.as_str(), ()).is_some() {
            return Err(bad("given twice".into()));
        }
    }
    let other_run = records.first().and_then(|first| {
        records
            .iter()
            .find(|r| r.env.cpu != first.env.cpu || r.env.bench_commit != first.env.bench_commit)
            .map(|other| (first, other))
    });
    match other_run {
        Some((first, other)) => Err(Error::InvalidInput(format!(
            "measured `{}` and `{}` come from different runs",
            first.scheme, other.scheme
        ))),
        None => Ok(()),
    }
}

impl ParamSet {
    /// FR-30: the parameters with every measured scheme's verification time
    /// replaced by its measurement. Records of schemes the model does not
    /// know (BLS, SLH-DSA-128f) are ignored. A measured size that differs
    /// from the specified one is an error: sizes are never replaced.
    pub fn with_measured(&self, records: &[MeasuredRecord]) -> Result<ParamSet> {
        check_run(records)?;
        let mut out = self.clone();
        for r in records {
            let Some(s) = out.schemes.get_mut(&r.scheme) else {
                continue;
            };
            if r.sizes.sig != s.sig_bytes.value || r.sizes.pk != s.pk_bytes.value {
                return Err(Error::InvalidInput(format!(
                    "measured `{}`: sizes {} / {} B differ from the specified {} / {} B",
                    r.scheme, r.sizes.pk, r.sizes.sig, s.pk_bytes.value, s.sig_bytes.value
                )));
            }
            s.verify = Some(VerifyCost::Absolute {
                ns: r.verify_param(),
            });
        }
        Ok(out)
    }
}

/// What a validation row compares.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Quantity {
    SigBytes,
    PkBytes,
    /// Time of one verification.
    VerifyNs,
    /// Verification time relative to the base scheme of the model
    /// (Ed25519), in per mille.
    VerifyRatio,
}

/// FR-31: one parameter, the model's value next to the measured one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Gap {
    pub scheme: String,
    pub quantity: Quantity,
    pub unit: Unit,
    /// `None`: the model has no figure for it (no published value).
    pub model: Option<u64>,
    /// Parameters behind the model's value, with their labels.
    pub trace: Trace,
    pub measured: u64,
    /// The measured value with its label, source and status.
    pub measured_param: Param,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub measured_ci95: Option<[u64; 2]>,
    /// `measured / model`, per mille (1000: equal).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ratio_permille: Option<u64>,
    /// `(measured - model) / model`, per mille, signed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub deviation_permille: Option<i64>,
}

/// The run behind the measurements.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RunInfo {
    pub scheme: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parameter_set: Option<String>,
    pub library: String,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Validation {
    pub env: RunEnv,
    pub runs: Vec<RunInfo>,
    pub gaps: Vec<Gap>,
}

/// `x / y` in per mille, rounded half away from zero; `None` when `y` is
/// not positive or the result does not fit.
pub(crate) fn permille(x: i128, y: i128) -> Option<i64> {
    if y <= 0 {
        return None;
    }
    let n = x.checked_mul(1000)?;
    let r = n.checked_add(n.signum() * (y / 2))? / y;
    i64::try_from(r).ok()
}

/// A measured value, in the unit of the model's value, as the exact
/// fraction `num / den` (den = 1 except for ratios of two medians), so that
/// gaps are rounded once.
#[derive(Clone, Copy)]
struct Exact {
    num: i128,
    den: i128,
}

fn gap(
    r: &MeasuredRecord,
    quantity: Quantity,
    model: Option<u64>,
    trace: Trace,
    measured: Param,
    exact: Exact,
    ci95: Option<[u64; 2]>,
) -> Gap {
    let scaled = model.and_then(|m| exact.den.checked_mul(i128::from(m)));
    let num = exact.num;
    Gap {
        scheme: r.scheme.clone(),
        quantity,
        unit: measured.unit,
        ratio_permille: scaled
            .and_then(|y| permille(num, y))
            .and_then(|v| u64::try_from(v).ok()),
        deviation_permille: scaled.and_then(|y| permille(num - y, y)),
        model,
        trace,
        measured: measured.value,
        measured_param: measured,
        measured_ci95: ci95,
    }
}

/// FR-31: for each measured scheme the model knows, its sizes, its
/// verification time and, when the model has one, its published ratio to
/// the base scheme, each next to the measurement. Nothing is corrected.
pub fn validation(params: &ParamSet, records: &[MeasuredRecord]) -> Result<Validation> {
    check_run(records)?;
    let first = records
        .first()
        .ok_or_else(|| Error::InvalidInput("no measurement given".into()))?;
    let by_scheme: BTreeMap<&str, &MeasuredRecord> =
        records.iter().map(|r| (r.scheme.as_str(), r)).collect();
    let mut gaps = Vec::new();
    for r in records {
        let Some(s) = params.schemes.get(&r.scheme) else {
            continue;
        };
        for (q, field, p, m) in [
            (Quantity::SigBytes, "sig_bytes", &s.sig_bytes, r.sizes.sig),
            (Quantity::PkBytes, "pk_bytes", &s.pk_bytes, r.sizes.pk),
        ] {
            let mut t = Trace::default();
            let v = t.using(p);
            let exact = Exact {
                num: i128::from(m),
                den: 1,
            };
            gaps.push(gap(r, q, Some(v), t, r.size_param(field, m), exact, None));
        }
        let mut t = Trace::default();
        let component = SigComponent {
            scheme: r.scheme.clone(),
            pk: PkTransport::Registered,
        };
        let model_ns = verify_ns_per_signer(params, &[component], &mut t)?;
        let e = &r.timings_ns.verify;
        let exact = Exact {
            num: i128::from(e.median),
            den: 1,
        };
        gaps.push(gap(
            r,
            Quantity::VerifyNs,
            model_ns,
            t,
            r.verify_param(),
            exact,
            Some(e.ci95),
        ));
        // The published ratio, when the base scheme was measured in the same run.
        let published = match &s.verify {
            Some(VerifyCost::Relative {
                base,
                ratio_permille,
            }) => by_scheme.get(base.as_str()).map(|b| (b, ratio_permille)),
            _ => None,
        };
        if let Some((b, ratio_permille)) = published {
            let mut t = Trace::default();
            let model = t.using(ratio_permille);
            // The model's ratio is in per mille: so is the measured one.
            let exact = Exact {
                num: i128::from(e.median) * 1000,
                den: i128::from(b.timings_ns.verify.median),
            };
            let shown =
                permille(i128::from(e.median), exact.den).and_then(|v| u64::try_from(v).ok());
            if let Some(value) = shown {
                let note = format!(
                    "Rapport des médianes de vérification de {} et de {}.",
                    r.source(),
                    b.source()
                );
                let measured = r.param("verify_ratio_permille", value, Unit::Permille, note);
                gaps.push(gap(
                    r,
                    Quantity::VerifyRatio,
                    Some(model),
                    t,
                    measured,
                    exact,
                    None,
                ));
            }
        }
    }
    Ok(Validation {
        env: first.env.clone(),
        runs: records
            .iter()
            .map(|r| RunInfo {
                scheme: r.scheme.clone(),
                parameter_set: r.parameter_set.clone(),
                library: r.library_label(),
                source: r.source(),
            })
            .collect(),
        gaps,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The real run of palier 2.
    pub(crate) fn run() -> Vec<MeasuredRecord> {
        [
            include_str!("../../../data/measured/2026-12-07-ed25519.json"),
            include_str!("../../../data/measured/2026-12-07-falcon-512.json"),
            include_str!("../../../data/measured/2026-12-07-falcon-1024.json"),
            include_str!("../../../data/measured/2026-12-07-ml-dsa-44.json"),
            include_str!("../../../data/measured/2026-12-07-ml-dsa-65.json"),
            include_str!("../../../data/measured/2026-12-07-ml-dsa-87.json"),
            include_str!("../../../data/measured/2026-12-07-slh-dsa-128s.json"),
            include_str!("../../../data/measured/2026-12-07-slh-dsa-128f.json"),
            include_str!("../../../data/measured/2026-12-07-bls12-381.json"),
        ]
        .iter()
        .map(|s| serde_json::from_str(s).unwrap())
        .collect()
    }

    fn params() -> ParamSet {
        ParamSet::embedded().unwrap()
    }

    fn verify_ns(p: &ParamSet, id: &str) -> Option<u64> {
        let c = SigComponent {
            scheme: id.into(),
            pk: PkTransport::Registered,
        };
        verify_ns_per_signer(p, &[c], &mut Trace::default()).unwrap()
    }

    #[test]
    fn records_of_the_real_run_parse_with_whole_nanoseconds() {
        let r = run();
        assert_eq!(r.len(), 9);
        let ed = &r[0];
        assert_eq!(ed.scheme, "ed25519");
        assert_eq!(ed.timings_ns.verify.median, 38_963);
        assert!(ed.timings_ns.verify.ci95[0] <= 38_963 && 38_963 <= ed.timings_ns.verify.ci95[1]);
        assert_eq!(ed.source(), "data/measured/2026-12-07-ed25519.json");
    }

    #[test]
    fn measured_times_replace_the_published_ones_with_their_label() {
        let p = params();
        assert_eq!(verify_ns(&p, "ml-dsa-65"), None);
        let m = p.with_measured(&run()).unwrap();
        assert_eq!(verify_ns(&m, "ed25519"), Some(38_963));
        assert_eq!(verify_ns(&m, "ml-dsa-65").map(|n| n > 0), Some(true));
        let Some(VerifyCost::Absolute { ns }) = &m.schemes["falcon-512"].verify else {
            panic!("falcon-512 should have an absolute measured time");
        };
        assert_eq!(ns.provenance, Provenance::Measured);
        assert_eq!(ns.status, Status::Verified);
        assert_eq!(
            ns.source.as_deref(),
            Some("data/measured/2026-12-07-falcon-512.json")
        );
        // Sizes are untouched.
        assert_eq!(
            m.schemes["falcon-512"].sig_bytes,
            p.schemes["falcon-512"].sig_bytes
        );
    }

    #[test]
    fn no_record_means_the_parameters_unchanged() {
        assert_eq!(params().with_measured(&[]).unwrap(), params());
    }

    #[test]
    fn a_size_that_differs_from_the_spec_is_refused() {
        let mut r = run();
        r[1].sizes.sig += 1;
        assert!(matches!(
            params().with_measured(&r),
            Err(Error::InvalidInput(_))
        ));
    }

    #[test]
    fn records_of_two_runs_are_refused() {
        let mut r = run();
        r[2].env.bench_commit = "another".into();
        assert!(params().with_measured(&r).is_err());
        let mut r = run();
        r.push(r[0].clone());
        assert!(params().with_measured(&r).is_err());
    }

    #[test]
    fn a_dirty_run_stays_to_verify() {
        let mut r = run();
        for x in &mut r {
            x.env.bench_commit.push_str("-dirty");
        }
        let m = params().with_measured(&r).unwrap();
        let Some(VerifyCost::Absolute { ns }) = &m.schemes["ed25519"].verify else {
            panic!("absolute expected");
        };
        assert_eq!(ns.status, Status::ToVerify);
    }

    #[test]
    fn validation_shows_the_gaps_without_correcting_them() {
        let v = validation(&params(), &run()).unwrap();
        let find = |s: &str, q: Quantity| v.gaps.iter().find(|g| g.scheme == s && g.quantity == q);
        // Sizes: equal to the spec.
        for g in v.gaps.iter().filter(|g| g.unit == Unit::Bytes) {
            assert_eq!(
                g.deviation_permille,
                Some(0),
                "{} {:?}",
                g.scheme,
                g.quantity
            );
        }
        // Ed25519: 40 µs assumed, 38 963 ns measured.
        let ed = find("ed25519", Quantity::VerifyNs).unwrap();
        assert_eq!((ed.model, ed.measured), (Some(40_000), 38_963));
        assert_eq!(ed.deviation_permille, Some(-26));
        assert_eq!(ed.trace.weakest, Some(Provenance::Assumption));
        // Falcon-512: Jump's 0.25 against the measured ratio.
        let f = find("falcon-512", Quantity::VerifyRatio).unwrap();
        assert_eq!(f.model, Some(250));
        assert_eq!(f.measured, 668);
        // Rounded once, from the medians: 26 010 / 38 963 / 0.25.
        assert_eq!(f.ratio_permille, Some(2670));
        assert!(
            f.measured_param
                .note
                .as_deref()
                .unwrap()
                .contains("ed25519.json")
        );
        assert!(f.trace.to_verify);
        // No published time: shown as new, no deviation.
        let new = find("ml-dsa-65", Quantity::VerifyNs).unwrap();
        assert_eq!((new.model, new.deviation_permille), (None, None));
        // Schemes outside the model are listed as runs only.
        assert!(v.gaps.iter().all(|g| g.scheme != "bls12-381"));
        assert_eq!(v.runs.len(), 9);
        assert!(validation(&params(), &[]).is_err());
    }

    #[test]
    fn permille_rounds_half_away_from_zero_and_never_wraps() {
        assert_eq!(permille(38_963 - 40_000, 40_000), Some(-26));
        assert_eq!(permille(5, 10_000), Some(1));
        assert_eq!(permille(-10, 10), Some(-1000));
        assert_eq!(permille(5, 0), None);
        assert_eq!(permille(26_010, 38_963), Some(668));
        assert_eq!(permille(i128::from(u64::MAX), 1), None);
    }

    #[test]
    fn invalid_records_are_refused() {
        let base = run();
        let refused = |change: fn(&mut MeasuredRecord)| {
            let mut r = base.clone();
            change(&mut r[0]);
            params().with_measured(&r).is_err()
        };
        assert!(refused(|r| r.timings_ns.verify.median = 0));
        assert!(refused(|r| r.timings_ns.verify.ci95 = [2, 1]));
        assert!(refused(|r| r.provenance = Provenance::Paper));
        assert!(refused(|r| r.env.date = "07/12/2026".into()));
        // A record without a median does not even parse.
        let text = include_str!("../../../data/measured/2026-12-07-ed25519.json");
        let mut v: serde_json::Value = serde_json::from_str(text).unwrap();
        v["timings_ns"]["verify"]
            .as_object_mut()
            .unwrap()
            .remove("median");
        assert!(serde_json::from_value::<MeasuredRecord>(v).is_err());
    }

    #[test]
    fn a_dirty_run_is_to_verify_on_the_validation_page_too() {
        let mut r = run();
        for x in &mut r {
            x.env.bench_commit.push_str("-dirty");
        }
        let v = validation(&params(), &r).unwrap();
        assert!(
            v.gaps
                .iter()
                .all(|g| g.measured_param.status == Status::ToVerify)
        );
    }
}
