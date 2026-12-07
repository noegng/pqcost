//! Measurements of `pqagg` (`data/measured/aggregation/*.json`, FR-51) next
//! to the model's published aggregate sizes (RQ3).
//!
//! The core does no I/O: the caller passes the records. Nothing measured
//! replaces a published point; each measured size is shown beside what the
//! model would use at the same number of signers, with the basis of that
//! figure (published point, upper bound, interpolation, beyond the range).

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::measured::{RunEnv, permille};
use crate::params::ParamSet;
use crate::provenance::{Param, Provenance, Status, Trace, Unit, is_iso_date};
use crate::qc::{SizeBasis, table_size};

/// One `data/measured/aggregation/<date>-<construction>[-rateR]-<n>.json`,
/// reduced to what the dashboard shows. Unknown fields are ignored.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AggRecord {
    pub construction: String,
    pub family: String,
    pub scheme: String,
    pub library: AggLibrary,
    pub n: u64,
    pub distinct_signers: u64,
    pub settings: AggSettings,
    pub sizes: AggSizes,
    pub timings_ns: AggTimings,
    pub altered_aggregate_rejected: bool,
    pub peak_memory_bytes: u64,
    #[serde(default)]
    pub notes: Vec<String>,
    pub env: RunEnv,
    pub provenance: Provenance,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AggLibrary {
    pub name: String,
    pub repo: String,
    pub commit: String,
}

/// The settings the dashboard needs; the others stay in the JSON.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AggSettings {
    /// leanVM's WHIR code rate `2^-log_inv_rate`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub log_inv_rate: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub low_memory: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AggSizes {
    pub aggregate_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AggTimings {
    /// Key generation and signing, once, before any aggregation.
    pub prepare: u64,
    pub aggregate: Spread,
    pub verify: Spread,
}

/// Median and extremes of the measured passes, in nanoseconds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Spread {
    pub median: u64,
    pub min: u64,
    pub max: u64,
    pub samples: u64,
}

impl AggRecord {
    /// Code rate of the run, when the construction has one.
    fn rate(&self) -> Option<u64> {
        self.settings.log_inv_rate.filter(|r| *r > 0)
    }

    /// Path of the file in the repository, as `pqagg` names it.
    pub fn source(&self) -> String {
        let rate = self.rate().map_or(String::new(), |r| format!("-rate{r}"));
        format!(
            "data/measured/aggregation/{}-{}{rate}-{}.json",
            self.env.date, self.construction, self.n
        )
    }

    /// The construction of `params/consensus.toml` this run measures, if
    /// any. leanVM's published points are at the WHIR rate 1/2
    /// (`log_inv_rate` 1): a run at another rate has no model value.
    fn model_id(&self) -> Option<&str> {
        match self.rate() {
            Some(r) if r != 1 => None,
            _ => Some(self.construction.as_str()),
        }
    }

    fn param(&self, field: &str, value: u64, unit: Unit, note: String) -> Param {
        let rate = self.rate().map_or(String::new(), |r| format!(".rate{r}"));
        Param {
            id: format!(
                "measured.aggregation.{}{rate}.{}.{field}",
                self.construction, self.n
            ),
            value,
            unit,
            provenance: Provenance::Measured,
            status: if self.env.bench_commit.ends_with("-dirty") {
                Status::ToVerify
            } else {
                Status::Verified
            },
            source: Some(self.source()),
            retrieved: self.env.date.clone(),
            note: Some(note),
        }
    }

    fn library_label(&self) -> String {
        let commit = self.library.commit.get(..7).unwrap_or(&self.library.commit);
        format!("{} {commit}", self.library.name)
    }

    fn spread_note(&self, s: &Spread) -> String {
        format!(
            "Médiane de {} passages (min {} ns, max {} ns) après un passage d'échauffement ; {} ; {}.",
            s.samples,
            s.min,
            s.max,
            self.library_label(),
            self.env.cpu
        )
    }
}

/// Checks a set of records: measured provenance, valid date, consistent
/// figures, an altered aggregate refused, one record per (construction,
/// rate, n), and a single run (same CPU and bench commit).
fn check_run(records: &[AggRecord]) -> Result<()> {
    let mut seen = BTreeSet::new();
    for r in records {
        let bad = |reason: &str| {
            Error::InvalidInput(format!(
                "aggregation `{}` n={}: {reason}",
                r.construction, r.n
            ))
        };
        if r.provenance != Provenance::Measured {
            return Err(bad("provenance is not `measured`"));
        }
        if !is_iso_date(&r.env.date) {
            return Err(bad("`env.date` must be a YYYY-MM-DD date"));
        }
        if r.n == 0 || r.distinct_signers == 0 || r.distinct_signers > r.n {
            return Err(bad("signer counts are invalid"));
        }
        if r.sizes.aggregate_bytes == 0 || r.peak_memory_bytes == 0 {
            return Err(bad("size or memory is zero"));
        }
        for s in [&r.timings_ns.aggregate, &r.timings_ns.verify] {
            if s.median == 0 || s.samples == 0 || s.min > s.median || s.median > s.max {
                return Err(bad("a timing is invalid"));
            }
        }
        if !r.altered_aggregate_rejected {
            return Err(bad("an altered aggregate was not shown to be refused"));
        }
        if !seen.insert((r.construction.as_str(), r.rate(), r.n)) {
            return Err(bad("given twice"));
        }
    }
    let first = records.first();
    match first.and_then(|f| {
        records
            .iter()
            .find(|r| r.env.cpu != f.env.cpu || r.env.bench_commit != f.env.bench_commit)
    }) {
        Some(other) => Err(Error::InvalidInput(format!(
            "aggregation `{}` n={} comes from another run",
            other.construction, other.n
        ))),
        None => Ok(()),
    }
}

/// The model's aggregate size at the measured number of signers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ModelSize {
    pub bytes: u64,
    pub basis: SizeBasis,
    pub trace: Trace,
    /// `measured / model`, per mille (1000: equal).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ratio_permille: Option<u64>,
    /// `(measured - model) / model`, per mille, signed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub deviation_permille: Option<i64>,
}

/// One measured run, its labelled values, and the model's size beside it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AggRow {
    pub construction: String,
    pub family: String,
    pub scheme: String,
    pub library: String,
    pub repo: String,
    pub source: String,
    pub n: u64,
    pub distinct_signers: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub log_inv_rate: Option<u64>,
    pub low_memory: bool,
    pub aggregate_bytes: Param,
    pub aggregate_ns: Param,
    pub verify_ns: Param,
    pub peak_memory_bytes: Param,
    /// `None`: the model has no figure for this construction or setting.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<ModelSize>,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AggValidation {
    pub env: RunEnv,
    pub rows: Vec<AggRow>,
}

/// RQ3: every measured aggregation run, ordered by construction, rate and
/// n, each with the model's size at the same n when the model has one.
pub fn aggregation_validation(params: &ParamSet, records: &[AggRecord]) -> Result<AggValidation> {
    check_run(records)?;
    let first = records
        .first()
        .ok_or_else(|| Error::InvalidInput("no aggregation measurement given".into()))?;
    let mut sorted: Vec<&AggRecord> = records.iter().collect();
    sorted.sort_by(|a, b| (&a.construction, a.rate(), a.n).cmp(&(&b.construction, b.rate(), b.n)));
    let mut rows = Vec::with_capacity(sorted.len());
    for r in sorted {
        let measured = r.sizes.aggregate_bytes;
        let model = match r
            .model_id()
            .and_then(|id| params.consensus.aggregations.get(id))
        {
            Some(agg) => {
                let mut trace = Trace::default();
                let (bytes, basis) = table_size(agg, r.n, &mut trace)?;
                let (m, y) = (i128::from(measured), i128::from(bytes));
                Some(ModelSize {
                    bytes,
                    basis,
                    trace,
                    ratio_permille: permille(m, y).and_then(|v| u64::try_from(v).ok()),
                    deviation_permille: permille(m - y, y),
                })
            }
            None => None,
        };
        let t = &r.timings_ns;
        rows.push(AggRow {
            construction: r.construction.clone(),
            family: r.family.clone(),
            scheme: r.scheme.clone(),
            library: r.library_label(),
            repo: r.library.repo.clone(),
            source: r.source(),
            n: r.n,
            distinct_signers: r.distinct_signers,
            log_inv_rate: r.rate(),
            low_memory: r.settings.low_memory.unwrap_or(false),
            aggregate_bytes: r.param(
                "aggregate_bytes",
                measured,
                Unit::Bytes,
                format!("Agrégat encodé produit par {}.", r.library_label()),
            ),
            aggregate_ns: r.param(
                "aggregate_ns",
                t.aggregate.median,
                Unit::Nanoseconds,
                r.spread_note(&t.aggregate),
            ),
            verify_ns: r.param(
                "verify_ns",
                t.verify.median,
                Unit::Nanoseconds,
                r.spread_note(&t.verify),
            ),
            peak_memory_bytes: r.param(
                "peak_memory_bytes",
                r.peak_memory_bytes,
                Unit::Bytes,
                "Pic de mémoire résidente du processus, génération des signataires comprise."
                    .into(),
            ),
            model,
            notes: r.notes.clone(),
        });
    }
    Ok(AggValidation {
        env: first.env.clone(),
        rows,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(construction: &str, rate: Option<u64>, n: u64, bytes: u64) -> AggRecord {
        let spread = Spread {
            median: 10,
            min: 9,
            max: 12,
            samples: 3,
        };
        AggRecord {
            construction: construction.into(),
            family: "proof".into(),
            scheme: "leanXMSS".into(),
            library: AggLibrary {
                name: "leanVM".into(),
                repo: "https://example.org".into(),
                commit: "4c68f7e51c1c7b2e2db780760c17c357a04300ca".into(),
            },
            n,
            distinct_signers: n,
            settings: AggSettings {
                log_inv_rate: rate,
                low_memory: None,
            },
            sizes: AggSizes {
                aggregate_bytes: bytes,
            },
            timings_ns: AggTimings {
                prepare: 1,
                aggregate: spread.clone(),
                verify: spread,
            },
            altered_aggregate_rejected: true,
            peak_memory_bytes: 1 << 30,
            notes: vec![],
            env: RunEnv {
                cpu: "Apple M5".into(),
                os: "Darwin".into(),
                arch: None,
                rustc: "rustc".into(),
                bench_commit: "abc".into(),
                bench_profile: None,
                date: "2026-12-07".into(),
            },
            provenance: Provenance::Measured,
        }
    }

    fn params() -> ParamSet {
        ParamSet::embedded().unwrap()
    }

    #[test]
    fn rate_one_leanvm_is_compared_with_the_published_point() {
        // One published point (1550 signers, 346 112 B): 1000 is below it.
        let v = aggregation_validation(
            &params(),
            &[
                record("leanvm-xmss", Some(1), 1000, 199_000),
                record("leanvm-xmss", Some(2), 1000, 150_000),
            ],
        )
        .unwrap();
        let m = v.rows[0].model.as_ref().unwrap();
        assert_eq!((m.bytes, m.basis), (346_112, SizeBasis::UpperBound));
        assert_eq!(m.ratio_permille, Some(575)); // 199 000 / 346 112
        assert_eq!(m.deviation_permille, Some(-425));
        assert_eq!(v.rows[1].model, None, "rate 1/4 has no published value");
        assert_eq!(
            v.rows[0].source,
            "data/measured/aggregation/2026-12-07-leanvm-xmss-rate1-1000.json"
        );
        assert_eq!(v.rows[0].aggregate_bytes.provenance, Provenance::Measured);
    }

    #[test]
    fn unknown_constructions_have_no_model_value() {
        let v = aggregation_validation(&params(), &[record("falcon-labrador", None, 8, 75_000)])
            .unwrap();
        assert_eq!(v.rows[0].model, None);
        assert_eq!(
            v.rows[0].source,
            "data/measured/aggregation/2026-12-07-falcon-labrador-8.json"
        );
    }

    #[test]
    fn rows_are_ordered_by_construction_rate_and_n() {
        let v = aggregation_validation(
            &params(),
            &[
                record("lemur", None, 8192, 1),
                record("lemur", None, 100, 1),
                record("leanvm-xmss", Some(2), 100, 1),
                record("leanvm-xmss", Some(1), 100, 1),
            ],
        )
        .unwrap();
        let order: Vec<_> = v
            .rows
            .iter()
            .map(|r| (r.construction.as_str(), r.log_inv_rate, r.n))
            .collect();
        assert_eq!(
            order,
            [
                ("leanvm-xmss", Some(1), 100),
                ("leanvm-xmss", Some(2), 100),
                ("lemur", None, 100),
                ("lemur", None, 8192)
            ]
        );
    }

    #[test]
    fn invalid_records_are_refused() {
        let p = params();
        let ok = record("lemur", None, 100, 1);
        let refused = |f: &dyn Fn(&mut AggRecord)| {
            let mut r = ok.clone();
            f(&mut r);
            aggregation_validation(&p, &[r]).is_err()
        };
        assert!(refused(&|r| r.provenance = Provenance::Paper));
        assert!(refused(&|r| r.env.date = "07/12/2026".into()));
        assert!(refused(&|r| r.distinct_signers = 101));
        assert!(refused(&|r| r.timings_ns.verify.median = 0));
        assert!(refused(&|r| r.timings_ns.aggregate.min = 11));
        assert!(refused(&|r| r.altered_aggregate_rejected = false));
        assert!(refused(&|r| r.sizes.aggregate_bytes = 0));
        assert!(aggregation_validation(&p, &[]).is_err());
        assert!(aggregation_validation(&p, &[ok.clone(), ok.clone()]).is_err());
        let mut other = ok.clone();
        other.n = 200;
        other.env.bench_commit = "def".into();
        assert!(aggregation_validation(&p, &[ok, other]).is_err());
    }

    /// Every committed run file parses, forms one run, and is compared with
    /// the model where the model has a published size.
    #[test]
    fn committed_runs_validate() {
        let dir = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../data/measured/aggregation"
        );
        let records: Vec<AggRecord> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| {
                serde_json::from_str(&std::fs::read_to_string(e.unwrap().path()).unwrap()).unwrap()
            })
            .collect();
        assert!(!records.is_empty());
        let v = aggregation_validation(&params(), &records).unwrap();
        assert_eq!(v.rows.len(), records.len());
        for r in &v.rows {
            assert_eq!(
                r.source
                    .rsplit('/')
                    .next()
                    .map(|f| f.starts_with(&r.aggregate_bytes.retrieved)),
                Some(true)
            );
            let compared = r.model.is_some();
            match (r.construction.as_str(), r.log_inv_rate) {
                ("leanvm-xmss", Some(1)) | ("lemur", None) => assert!(compared, "{}", r.source),
                _ => assert!(!compared, "{}", r.source),
            }
        }
        for c in ["leanvm-xmss", "lemur", "falcon-labrador"] {
            assert!(v.rows.iter().any(|r| r.construction == c), "{c} measured");
        }
    }

    #[test]
    fn dirty_runs_stay_to_verify() {
        let mut r = record("lemur", None, 100, 1);
        r.env.bench_commit = "abc-dirty".into();
        let v = aggregation_validation(&params(), &[r]).unwrap();
        assert_eq!(v.rows[0].verify_ns.status, Status::ToVerify);
    }
}
