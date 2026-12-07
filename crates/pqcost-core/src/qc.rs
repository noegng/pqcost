//! Quorum certificate size per family (PRD §7, FR-03).

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::math::{BITS_PER_BYTE_U64 as BITS_PER_BYTE, mul, to_u64};
use crate::params::{AggFamily, Aggregation, ParamSet};
use crate::provenance::Trace;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BlsEncoding {
    Compressed,
    Uncompressed,
}

/// Which certificate to size. The BLS encoding has no default on purpose:
/// PRD §14.2 is not settled, so the caller must choose.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "family", rename_all = "snake_case", deny_unknown_fields)]
pub enum QcSpec {
    /// `σ_agg + ⌈n/8⌉`
    Bls { encoding: BlsEncoding },
    /// `q × σ + ⌈n/8⌉`
    Individual { scheme: String },
    /// `f(q)` from published tables.
    SyncLatticeMultisig { construction: String },
    /// `p(q) + ⌈n/8⌉` from published tables.
    Proof { construction: String },
    /// No certificate; the cost moves to vote messages.
    Certificateless { scheme: String },
}

/// How the certificate size relates to the labelled figures.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SizeBasis {
    /// Closed formula over labelled sizes.
    Formula,
    /// Exactly a published point.
    PublishedPoint,
    /// Linear interpolation between two published points.
    Interpolated,
    /// Fewer signers than the smallest published point: its size is used as
    /// an upper bound.
    UpperBound,
    /// More signers than any published point: the last size is reported, but
    /// nothing supports it. The UI must warn.
    BeyondPublishedRange,
}

/// Vote traffic that replaces the certificate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VoteMessages {
    /// Votes each node receives per round (one per validator).
    pub votes_per_node: u64,
    pub vote_bytes_per_node: u64,
    /// All-to-all dissemination: `n²` messages in the network.
    pub votes_network: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct QcResult {
    pub validators: u64,
    pub quorum: u64,
    pub certificate_bytes: u64,
    pub bitmap_bytes: u64,
    pub total_bytes: u64,
    pub basis: SizeBasis,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub msgs: Option<VoteMessages>,
    pub trace: Trace,
}

/// `q = ⌊num × n / den⌋ + 1`, with the fraction taken from `params/`.
pub fn quorum(params: &ParamSet, validators: u64, trace: &mut Trace) -> Result<u64> {
    if validators == 0 {
        return Err(Error::InvalidInput(
            "at least one validator is required".into(),
        ));
    }
    let num = u128::from(trace.using(&params.consensus.quorum_numerator));
    let den = u128::from(trace.using(&params.consensus.quorum_denominator));
    let q = mul("quorum", &[num, u128::from(validators)])? / den + 1;
    to_u64("quorum", q)
}

/// Signer bitmap: one bit per validator.
pub fn bitmap_bytes(validators: u64) -> u64 {
    validators.div_ceil(BITS_PER_BYTE)
}

/// Size of an aggregate over `signers` signatures, from the published points.
pub fn table_size(agg: &Aggregation, signers: u64, trace: &mut Trace) -> Result<(u64, SizeBasis)> {
    let points = &agg.points;
    let idx = points.partition_point(|p| p.signers < signers);
    match (
        idx.checked_sub(1).and_then(|i| points.get(i)),
        points.get(idx),
    ) {
        (_, Some(hi)) if hi.signers == signers => {
            Ok((trace.using(&hi.param), SizeBasis::PublishedPoint))
        }
        (None, Some(hi)) => Ok((trace.using(&hi.param), SizeBasis::UpperBound)),
        (Some(lo), None) => Ok((trace.using(&lo.param), SizeBasis::BeyondPublishedRange)),
        (Some(lo), Some(hi)) => {
            let (y0, y1) = (trace.using(&lo.param), trace.using(&hi.param));
            // The loader guarantees sorted, non-decreasing points, but this
            // function is public: do not trust the caller's table.
            let unsorted =
                || Error::InvalidInput(format!("construction `{}` is not sorted", agg.id));
            let rise = y1.checked_sub(y0).ok_or_else(unsorted)?;
            let span = hi.signers.checked_sub(lo.signers).ok_or_else(unsorted)?;
            let run = signers.checked_sub(lo.signers).ok_or_else(unsorted)?;
            let step = mul("interpolation", &[u128::from(rise), u128::from(run)])?
                .div_ceil(u128::from(span));
            Ok((
                to_u64("interpolation", u128::from(y0) + step)?,
                SizeBasis::Interpolated,
            ))
        }
        (None, None) => Err(Error::InvalidInput(format!(
            "construction `{}` has no published point",
            agg.id
        ))),
    }
}

fn construction<'a>(
    params: &'a ParamSet,
    id: &str,
    expected: AggFamily,
) -> Result<&'a Aggregation> {
    let agg = params.aggregation(id)?;
    if agg.family != expected {
        return Err(Error::FamilyMismatch {
            construction: id.to_owned(),
            expected: expected.name(),
            actual: agg.family.name(),
        });
    }
    Ok(agg)
}

/// FR-03: certificate size for `validators` validators.
pub fn qc_size(params: &ParamSet, spec: &QcSpec, validators: u64) -> Result<QcResult> {
    let mut trace = Trace::default();
    let q = quorum(params, validators, &mut trace)?;
    let bitmap = bitmap_bytes(validators);
    let what = "certificate size";
    let mut msgs = None;
    let (certificate, bitmap, basis) = match spec {
        QcSpec::Bls { encoding } => {
            let c = &params.consensus;
            let sig = match encoding {
                BlsEncoding::Compressed => trace.using(&c.bls_sig_compressed_bytes),
                BlsEncoding::Uncompressed => trace.using(&c.bls_sig_uncompressed_bytes),
            };
            (sig, bitmap, SizeBasis::Formula)
        }
        QcSpec::Individual { scheme } => {
            let sig = trace.using(&params.scheme(scheme)?.sig_bytes);
            let total = mul(what, &[u128::from(q), u128::from(sig)])?;
            (to_u64(what, total)?, bitmap, SizeBasis::Formula)
        }
        QcSpec::SyncLatticeMultisig { construction: id } => {
            let agg = construction(params, id, AggFamily::SyncLatticeMultisig)?;
            let (size, basis) = table_size(agg, q, &mut trace)?;
            // PRD §7 gives `f(n)` without a bitmap. The aggregate itself does
            // not name its signers: a real certificate would add one.
            (size, 0, basis)
        }
        QcSpec::Proof { construction: id } => {
            let agg = construction(params, id, AggFamily::Proof)?;
            let (size, basis) = table_size(agg, q, &mut trace)?;
            (size, bitmap, basis)
        }
        QcSpec::Certificateless { scheme } => {
            let sig = trace.using(&params.scheme(scheme)?.sig_bytes);
            let n = u128::from(validators);
            msgs = Some(VoteMessages {
                votes_per_node: validators,
                vote_bytes_per_node: to_u64(what, mul(what, &[n, u128::from(sig)])?)?,
                votes_network: to_u64(what, mul(what, &[n, n])?)?,
            });
            (0, 0, SizeBasis::Formula)
        }
    };
    let total = certificate
        .checked_add(bitmap)
        .ok_or(Error::Overflow(what))?;
    Ok(QcResult {
        validators,
        quorum: q,
        certificate_bytes: certificate,
        bitmap_bytes: bitmap,
        total_bytes: total,
        basis,
        msgs,
        trace,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::params::Point;
    use crate::provenance::{Param, Provenance, Status, Unit};

    fn params() -> ParamSet {
        ParamSet::embedded().unwrap()
    }

    #[test]
    fn quorum_known_values() {
        let p = params();
        let mut t = Trace::default();
        for (n, q) in [(1, 1), (3, 3), (4, 3), (100, 67), (1000, 667)] {
            assert_eq!(quorum(&p, n, &mut t).unwrap(), q, "n = {n}");
        }
        assert!(quorum(&p, 0, &mut t).is_err());
    }

    #[test]
    fn bitmap_is_one_bit_per_validator() {
        assert_eq!(bitmap_bytes(1), 1);
        assert_eq!(bitmap_bytes(8), 1);
        assert_eq!(bitmap_bytes(9), 2);
        assert_eq!(bitmap_bytes(1000), 125);
    }

    #[test]
    fn bls_certificate() {
        let p = params();
        let spec = |encoding| QcSpec::Bls { encoding };
        let c = qc_size(&p, &spec(BlsEncoding::Compressed), 1000).unwrap();
        assert_eq!(c.total_bytes, 96 + 125);
        let u = qc_size(&p, &spec(BlsEncoding::Uncompressed), 1000).unwrap();
        assert_eq!(u.total_bytes, 192 + 125);
        // Both BLS sizes are now checked against their source.
        assert!(!c.trace.to_verify);
    }

    #[test]
    fn individual_falcon_certificate() {
        let spec = QcSpec::Individual {
            scheme: "falcon-512".into(),
        };
        let r = qc_size(&params(), &spec, 1000).unwrap();
        // 667 × 666 + 125
        assert_eq!(r.certificate_bytes, 444_222);
        assert_eq!(r.total_bytes, 444_347);
        assert_eq!(r.basis, SizeBasis::Formula);
    }

    #[test]
    fn published_tables() {
        let p = params();
        let lemur = QcSpec::SyncLatticeMultisig {
            construction: "lemur".into(),
        };
        let r = qc_size(&p, &lemur, 1000).unwrap();
        assert_eq!((r.total_bytes, r.basis), (380_000, SizeBasis::UpperBound));
        assert_eq!(r.bitmap_bytes, 0);

        let squirrel = QcSpec::SyncLatticeMultisig {
            construction: "squirrel".into(),
        };
        // q = 4096 exactly for n = 6143 (floor(12286/3) = 4095).
        let r = qc_size(&p, &squirrel, 6143).unwrap();
        assert_eq!((r.quorum, r.basis), (4096, SizeBasis::PublishedPoint));
        let r = qc_size(&p, &squirrel, 10_000).unwrap();
        assert_eq!(r.basis, SizeBasis::BeyondPublishedRange);

        let aerie = QcSpec::Proof {
            construction: "aerie-shared-salt".into(),
        };
        let r = qc_size(&p, &aerie, 30_000).unwrap();
        assert_eq!(r.quorum, 20_001);
        assert_eq!(r.total_bytes, 67_584 + 3_750);
    }

    #[test]
    fn family_mismatch_is_refused() {
        let spec = QcSpec::Proof {
            construction: "lemur".into(),
        };
        assert!(matches!(
            qc_size(&params(), &spec, 100),
            Err(Error::FamilyMismatch { .. })
        ));
    }

    #[test]
    fn certificateless_moves_cost_to_messages() {
        let spec = QcSpec::Certificateless {
            scheme: "falcon-512".into(),
        };
        let r = qc_size(&params(), &spec, 100).unwrap();
        assert_eq!(r.total_bytes, 0);
        let m = r.msgs.unwrap();
        assert_eq!(
            (m.votes_per_node, m.vote_bytes_per_node, m.votes_network),
            (100, 66_600, 10_000)
        );
    }

    #[test]
    fn interpolation_between_points() {
        let point = |signers, value| Point {
            signers,
            param: Param {
                id: format!("test.{signers}"),
                value,
                unit: Unit::Bytes,
                provenance: Provenance::Measured,
                status: Status::Verified,
                source: Some("test".into()),
                retrieved: "2026-11-13".into(),
                note: None,
            },
        };
        let agg = Aggregation {
            id: "test".into(),
            label: "test".into(),
            label_en: None,
            family: AggFamily::Proof,
            points: vec![point(100, 1000), point(200, 2000), point(400, 2001)],
            verify: None,
        };
        let mut t = Trace::default();
        let size = |n, t: &mut Trace| table_size(&agg, n, t).unwrap();
        assert_eq!(size(50, &mut t), (1000, SizeBasis::UpperBound));
        assert_eq!(size(100, &mut t), (1000, SizeBasis::PublishedPoint));
        assert_eq!(size(150, &mut t), (1500, SizeBasis::Interpolated));
        // Rounded up: 2000 + ceil(1 × 1 / 200)
        assert_eq!(size(201, &mut t), (2001, SizeBasis::Interpolated));
        assert_eq!(size(400, &mut t), (2001, SizeBasis::PublishedPoint));
        assert_eq!(size(401, &mut t), (2001, SizeBasis::BeyondPublishedRange));
    }
}
