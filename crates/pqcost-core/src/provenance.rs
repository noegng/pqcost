//! Provenance labels and the `Param` type: no number exists without a label.

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

/// Where a number comes from. Ordered from weakest to strongest so that the
/// weakest label of a derived value is the minimum over its inputs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Provenance {
    Assumption,
    Paper,
    Measured,
    Spec,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    ToVerify,
    Verified,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Unit {
    #[serde(rename = "bytes")]
    Bytes,
    #[serde(rename = "ns")]
    Nanoseconds,
    #[serde(rename = "permille")]
    Permille,
    #[serde(rename = "bps")]
    BitsPerSecond,
    #[serde(rename = "count")]
    Count,
}

/// A parameter as written in `params/*.toml`, before validation.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RawParam {
    pub value: u64,
    pub unit: Unit,
    pub provenance: Provenance,
    pub source: Option<String>,
    pub retrieved: String,
    pub status: Status,
    pub note: Option<String>,
}

/// A validated parameter with its identifier (`file.path.to.param`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Param {
    pub id: String,
    pub value: u64,
    pub unit: Unit,
    pub provenance: Provenance,
    pub status: Status,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    pub retrieved: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

impl RawParam {
    /// Applies the provenance rules and attaches the identifier.
    pub fn validate(self, id: &str, expected_unit: Unit) -> Result<Param> {
        let reject = |reason: &str| Error::ParamInvalid {
            id: id.to_owned(),
            reason: reason.to_owned(),
        };
        if self.unit != expected_unit {
            return Err(reject("unexpected unit"));
        }
        let source = self.source.filter(|s| !s.trim().is_empty());
        let note = self.note.filter(|s| !s.trim().is_empty());
        match self.provenance {
            Provenance::Assumption => {
                if note.is_none() {
                    return Err(reject("an assumption needs a `note` explaining it"));
                }
            }
            Provenance::Spec | Provenance::Paper | Provenance::Measured => {
                if source.is_none() {
                    return Err(reject("a `source` is required for this provenance"));
                }
            }
        }
        if !is_iso_date(&self.retrieved) {
            return Err(reject("`retrieved` must be a YYYY-MM-DD date"));
        }
        Ok(Param {
            id: id.to_owned(),
            value: self.value,
            unit: self.unit,
            provenance: self.provenance,
            status: self.status,
            source,
            retrieved: self.retrieved,
            note,
        })
    }
}

pub(crate) fn is_iso_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let digits = |r: std::ops::Range<usize>| b[r].iter().all(u8::is_ascii_digit);
    if !(digits(0..4) && digits(5..7) && digits(8..10)) {
        return false;
    }
    let month = (b[5] - b'0') * 10 + (b[6] - b'0');
    let day = (b[8] - b'0') * 10 + (b[9] - b'0');
    (1..=12).contains(&month) && (1..=31).contains(&day)
}

/// The parameters a derived value depends on, with the summary the dashboard
/// needs for its badges: weakest provenance and inherited `to_verify` flag.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Trace {
    /// `None` when the value depends on no parameter (pure user input).
    pub weakest: Option<Provenance>,
    pub to_verify: bool,
    pub params: Vec<Param>,
}

impl Trace {
    /// Records a parameter and returns its value.
    pub fn using(&mut self, param: &Param) -> u64 {
        if !self.params.iter().any(|p| p.id == param.id) {
            self.weakest = Some(match self.weakest {
                Some(w) => w.min(param.provenance),
                None => param.provenance,
            });
            self.to_verify |= param.status == Status::ToVerify;
            self.params.push(param.clone());
        }
        param.value
    }

    pub fn merge(&mut self, other: &Trace) {
        for p in &other.params {
            self.using(p);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(provenance: Provenance) -> RawParam {
        RawParam {
            value: 1,
            unit: Unit::Bytes,
            provenance,
            source: Some("https://example.org".into()),
            retrieved: "2026-11-13".into(),
            status: Status::Verified,
            note: Some("note".into()),
        }
    }

    #[test]
    fn source_is_mandatory_unless_assumption() {
        for p in [Provenance::Spec, Provenance::Paper, Provenance::Measured] {
            let mut r = raw(p);
            r.source = None;
            assert!(r.validate("x", Unit::Bytes).is_err());
        }
        let mut r = raw(Provenance::Assumption);
        r.source = None;
        assert!(r.validate("x", Unit::Bytes).is_ok());
    }

    #[test]
    fn assumption_needs_a_note() {
        let mut r = raw(Provenance::Assumption);
        r.note = Some("  ".into());
        assert!(r.validate("x", Unit::Bytes).is_err());
    }

    #[test]
    fn date_and_unit_are_checked() {
        let mut r = raw(Provenance::Spec);
        r.retrieved = "13/11/2026".into();
        assert!(r.validate("x", Unit::Bytes).is_err());
        let mut r = raw(Provenance::Spec);
        r.retrieved = "2026-13-01".into();
        assert!(r.validate("x", Unit::Bytes).is_err());
        assert!(raw(Provenance::Spec).validate("x", Unit::Count).is_err());
    }

    #[test]
    fn trace_keeps_weakest_label_and_to_verify() {
        let spec = raw(Provenance::Spec).validate("a", Unit::Bytes).unwrap();
        let mut paper = raw(Provenance::Paper).validate("b", Unit::Bytes).unwrap();
        paper.status = Status::ToVerify;
        let mut t = Trace::default();
        assert_eq!(t.weakest, None);
        t.using(&spec);
        assert_eq!((t.weakest, t.to_verify), (Some(Provenance::Spec), false));
        t.using(&paper);
        t.using(&paper);
        assert_eq!((t.weakest, t.to_verify), (Some(Provenance::Paper), true));
        assert_eq!(t.params.len(), 2);
    }
}
