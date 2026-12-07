//! Transaction size (PRD §7): `tx = overhead + msg + Σ(σ + π_carried)`.

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::math::{PERMILLE, mul, to_u64};
use crate::params::{ParamSet, VerifyCost};
use crate::provenance::Trace;

/// How the public key reaches the verifier.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PkTransport {
    /// The key travels with every signature (address = hash of the key).
    #[default]
    Carried,
    /// The key was registered once on chain and is only referenced.
    Registered,
}

/// Wire format of a transaction. Legacy and v0 start with a compact-u16
/// signature count; v1 (SIMD-0385) puts the signatures last, unprefixed.
#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize,
)]
#[serde(rename_all = "snake_case")]
pub enum TxVersion {
    #[default]
    Legacy,
    V0,
    V1,
}

/// One signature scheme used by each signer. Several components model a
/// hybrid signature (e.g. Ed25519 + Falcon-512 during a migration).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SigComponent {
    pub scheme: String,
    #[serde(default)]
    pub pk: PkTransport,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TxInput {
    /// Number of signers of the transaction.
    pub signers: u64,
    /// Size of the message (everything but the signature section). Defaults
    /// to the simple-transfer message of `params/solana.toml`.
    #[serde(default)]
    pub message_bytes: Option<u64>,
    /// Scheme(s) each signer signs with.
    pub signature: Vec<SigComponent>,
    /// Wire format; it only changes the signature count prefix.
    #[serde(default)]
    pub version: TxVersion,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LimitCheck {
    pub limit_bytes: u64,
    pub fits: bool,
    /// `limit - total`; negative when the transaction does not fit.
    pub margin_bytes: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TxResult {
    pub total_bytes: u64,
    pub prefix_bytes: u64,
    pub message_bytes: u64,
    pub signers: u64,
    pub sig_bytes_per_signer: u64,
    pub carried_pk_bytes_per_signer: u64,
    /// `signers × (σ + π_carried)`: the part of the transaction that depends
    /// on the signature scheme.
    pub auth_bytes: u64,
    pub legacy: LimitCheck,
    pub v1: LimitCheck,
    pub trace: Trace,
}

fn check(total: u64, limit: u64) -> Result<LimitCheck> {
    let margin = i128::from(limit) - i128::from(total);
    Ok(LimitCheck {
        limit_bytes: limit,
        fits: total <= limit,
        margin_bytes: i64::try_from(margin).map_err(|_| Error::Overflow("limit margin"))?,
    })
}

/// FR-01: transaction size and the 1232 / 4096 checks.
pub fn tx_size(params: &ParamSet, input: &TxInput) -> Result<TxResult> {
    if input.signers == 0 {
        return Err(Error::InvalidInput(
            "a transaction needs at least one signer".into(),
        ));
    }
    if input.signature.is_empty() {
        return Err(Error::InvalidInput(
            "at least one signature scheme is required".into(),
        ));
    }
    let mut trace = Trace::default();
    let mut sig: u128 = 0;
    let mut pk: u128 = 0;
    for c in &input.signature {
        let scheme = params.scheme(&c.scheme)?;
        sig += u128::from(trace.using(&scheme.sig_bytes));
        if c.pk == PkTransport::Carried && !scheme.address_is_pubkey {
            pk += u128::from(trace.using(&scheme.pk_bytes));
        }
    }
    let signatures = mul(
        "signature count",
        &[u128::from(input.signers), input.signature.len() as u128],
    )?;
    let prefix = if input.version == TxVersion::V1 {
        trace.using(&params.solana.v1_sig_count_prefix_bytes)
    } else {
        let max_signatures = trace.using(&params.solana.sig_count_prefix_max_signatures);
        if signatures > u128::from(max_signatures) {
            return Err(Error::InvalidInput(format!(
                "{signatures} signatures exceed the {max_signatures} the modelled count prefix can encode"
            )));
        }
        trace.using(&params.solana.sig_count_prefix_bytes)
    };
    let message = match input.message_bytes {
        Some(m) => m,
        None => trace.using(&params.solana.transfer_message_bytes),
    };
    let auth = mul("transaction size", &[u128::from(input.signers), sig + pk])?;
    let total = auth
        .checked_add(u128::from(prefix))
        .and_then(|t| t.checked_add(u128::from(message)))
        .ok_or(Error::Overflow("transaction size"))?;
    let total = to_u64("transaction size", total)?;
    let legacy = check(total, trace.using(&params.solana.legacy_tx_bytes))?;
    let v1 = check(total, trace.using(&params.solana.v1_tx_bytes))?;
    Ok(TxResult {
        total_bytes: total,
        prefix_bytes: prefix,
        message_bytes: message,
        signers: input.signers,
        sig_bytes_per_signer: to_u64("signature size", sig)?,
        carried_pk_bytes_per_signer: to_u64("public key size", pk)?,
        auth_bytes: to_u64("transaction size", auth)?,
        legacy,
        v1,
        trace,
    })
}

/// Verification time of one signer's signature(s), in nanoseconds.
/// `None` when a component has no labelled verification time.
pub fn verify_ns_per_signer(
    params: &ParamSet,
    components: &[SigComponent],
    trace: &mut Trace,
) -> Result<Option<u64>> {
    let mut total: u128 = 0;
    for c in components {
        let scheme = params.scheme(&c.scheme)?;
        let ns = match &scheme.verify {
            None => return Ok(None),
            Some(VerifyCost::Absolute { ns }) => u128::from(trace.using(ns)),
            Some(VerifyCost::Relative {
                base,
                ratio_permille,
            }) => {
                let base_ns = match &params.scheme(base)?.verify {
                    Some(VerifyCost::Absolute { ns }) => trace.using(ns),
                    _ => return Ok(None),
                };
                let ratio = trace.using(ratio_permille);
                mul(
                    "verification time",
                    &[u128::from(base_ns), u128::from(ratio)],
                )?
                .div_ceil(PERMILLE)
            }
        };
        total = total
            .checked_add(ns)
            .ok_or(Error::Overflow("verification time"))?;
    }
    Ok(Some(to_u64("verification time", total)?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::provenance::{Provenance, Status};

    fn params() -> ParamSet {
        ParamSet::embedded().unwrap()
    }

    fn input(signers: u64, comps: &[(&str, PkTransport)]) -> TxInput {
        TxInput {
            version: Default::default(),
            signers,
            message_bytes: None,
            signature: comps
                .iter()
                .map(|(s, pk)| SigComponent {
                    scheme: (*s).into(),
                    pk: *pk,
                })
                .collect(),
        }
    }

    #[test]
    fn ed25519_transfer_is_215_bytes() {
        let r = tx_size(&params(), &input(1, &[("ed25519", PkTransport::Carried)])).unwrap();
        // 1 (count) + 150 (message) + 64 (signature); the key is the address.
        assert_eq!(r.total_bytes, 215);
        assert_eq!(r.carried_pk_bytes_per_signer, 0);
        assert!(r.legacy.fits && r.v1.fits);
        assert_eq!(r.legacy.margin_bytes, 1232 - 215);
    }

    #[test]
    fn falcon_carried_breaks_legacy_but_fits_v1() {
        let r = tx_size(
            &params(),
            &input(1, &[("falcon-512", PkTransport::Carried)]),
        )
        .unwrap();
        assert_eq!(r.total_bytes, 1 + 150 + 666 + 897);
        assert!(!r.legacy.fits && r.v1.fits);
        assert_eq!(r.legacy.margin_bytes, 1232 - 1714);
    }

    #[test]
    fn falcon_registered_fits_legacy() {
        let r = tx_size(
            &params(),
            &input(1, &[("falcon-512", PkTransport::Registered)]),
        )
        .unwrap();
        assert_eq!(r.total_bytes, 817);
        assert!(r.legacy.fits);
    }

    #[test]
    fn two_ml_dsa_signers_fit_nowhere() {
        let mut i = input(2, &[("ml-dsa-44", PkTransport::Carried)]);
        i.message_bytes = Some(182);
        let r = tx_size(&params(), &i).unwrap();
        assert_eq!(r.total_bytes, 1 + 182 + 2 * (2420 + 1312));
        assert!(!r.legacy.fits && !r.v1.fits);
        // A user-supplied message size is an input, not a parameter.
        assert!(!r.trace.params.iter().any(|p| p.id.contains("transfer")));
    }

    #[test]
    fn hybrid_adds_both_signatures() {
        let r = tx_size(
            &params(),
            &input(
                1,
                &[
                    ("ed25519", PkTransport::Carried),
                    ("falcon-512", PkTransport::Registered),
                ],
            ),
        )
        .unwrap();
        assert_eq!(r.total_bytes, 1 + 150 + 64 + 666);
        assert_eq!(r.sig_bytes_per_signer, 730);
    }

    #[test]
    fn trace_inherits_to_verify_and_weakest_label() {
        let r = tx_size(&params(), &input(1, &[("ed25519", PkTransport::Carried)])).unwrap();
        // Every input of a simple Ed25519 transfer is now checked against
        // its source; a `to_verify` parameter still marks the whole trace.
        assert!(!r.trace.to_verify);
        assert_eq!(r.trace.weakest, Some(Provenance::Spec));
        let mut p = params();
        p.solana.transfer_message_bytes.status = Status::ToVerify;
        let r = tx_size(&p, &input(1, &[("ed25519", PkTransport::Carried)])).unwrap();
        assert!(r.trace.to_verify);
    }

    #[test]
    fn verify_time_follows_the_published_ratio() {
        let p = params();
        let mut t = Trace::default();
        let ed = verify_ns_per_signer(
            &p,
            &input(1, &[("ed25519", PkTransport::Carried)]).signature,
            &mut t,
        )
        .unwrap()
        .unwrap();
        let falcon = verify_ns_per_signer(
            &p,
            &input(1, &[("falcon-512", PkTransport::Carried)]).signature,
            &mut t,
        )
        .unwrap()
        .unwrap();
        assert_eq!(falcon * 4, ed);
        assert_eq!(t.weakest, Some(Provenance::Assumption));
        let unknown = verify_ns_per_signer(
            &p,
            &input(1, &[("ml-dsa-87", PkTransport::Carried)]).signature,
            &mut t,
        )
        .unwrap();
        assert_eq!(unknown, None);
    }

    #[test]
    fn invalid_inputs_are_typed_errors() {
        let p = params();
        assert!(matches!(
            tx_size(&p, &input(0, &[("ed25519", PkTransport::Carried)])),
            Err(Error::InvalidInput(_))
        ));
        assert!(matches!(
            tx_size(&p, &input(1, &[])),
            Err(Error::InvalidInput(_))
        ));
        assert!(matches!(
            tx_size(&p, &input(1, &[("rsa", PkTransport::Carried)])),
            Err(Error::UnknownScheme(_))
        ));
        let mut huge = input(1, &[("slh-dsa-128s", PkTransport::Carried)]);
        huge.message_bytes = Some(u64::MAX);
        assert!(matches!(tx_size(&p, &huge), Err(Error::Overflow(_))));
    }

    #[test]
    fn more_signatures_than_the_prefix_encodes_is_refused() {
        let p = params();
        let one = [("falcon-512", PkTransport::Registered)];
        assert!(tx_size(&p, &input(127, &one)).is_ok());
        assert!(matches!(
            tx_size(&p, &input(128, &one)),
            Err(Error::InvalidInput(_))
        ));
        // A hybrid signer counts for two signatures.
        let two = [
            ("ed25519", PkTransport::Carried),
            ("falcon-512", PkTransport::Registered),
        ];
        assert!(tx_size(&p, &input(63, &two)).is_ok());
        assert!(tx_size(&p, &input(64, &two)).is_err());
        assert!(tx_size(&p, &input(u64::MAX, &one)).is_err());
    }
}
