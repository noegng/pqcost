//! Loading and validation of `params/*.toml`.
//!
//! The core does no I/O: callers pass file contents as strings, or use
//! [`ParamSet::embedded`] which bakes the repository's `params/` in at compile
//! time.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize, de::DeserializeOwned};

use crate::error::{Error, Result};
use crate::provenance::{Param, Provenance, RawParam, Status, Unit};

/// How the verification time of a scheme is known.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum VerifyCost {
    /// Nanoseconds for one verification.
    Absolute { ns: Param },
    /// Ratio (per mille) to the absolute time of another scheme.
    Relative { base: String, ratio_permille: Param },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Scheme {
    pub id: String,
    pub label: String,
    pub security: String,
    pub post_quantum: bool,
    /// The account address is the public key itself (Ed25519 on Solana), so
    /// the key never needs to be carried next to the signature.
    pub address_is_pubkey: bool,
    pub sig_bytes: Param,
    pub pk_bytes: Param,
    /// `None`: no labelled figure exists yet, the model reports CPU as unknown.
    pub verify: Option<VerifyCost>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Solana {
    pub legacy_tx_bytes: Param,
    pub v1_tx_bytes: Param,
    pub ipv6_min_mtu_bytes: Param,
    pub network_headers_bytes: Param,
    pub sig_count_prefix_bytes: Param,
    /// Largest signature count the one-byte prefix can encode.
    pub sig_count_prefix_max_signatures: Param,
    /// v1 transactions put their signatures last, with no count prefix.
    pub v1_sig_count_prefix_bytes: Param,
    pub transfer_message_bytes: Param,
    pub fanout_factor_permille: Param,
    pub coding_overhead_permille: Param,
    pub storage_factor_permille: Param,
    pub migration: Migration,
}

/// A proof that migrates one account to a post-quantum key (PRD §7, FR-07).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MigrationProof {
    pub id: String,
    pub label: String,
    /// English label, for the dashboard's English version.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label_en: Option<String>,
    pub proof_bytes: Param,
    /// Time to produce the proof (user side), when published.
    pub prove_ns: Option<Param>,
    /// Time to verify the proof; `None` while no figure is published.
    pub verify_ns: Option<Param>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Migration {
    /// Fixed message bytes of one chunk transaction, outside the payload.
    pub chunk_message_bytes: Param,
    pub proofs: BTreeMap<String, MigrationProof>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AggFamily {
    SyncLatticeMultisig,
    Proof,
}

impl AggFamily {
    pub fn name(self) -> &'static str {
        match self {
            AggFamily::SyncLatticeMultisig => "sync_lattice_multisig",
            AggFamily::Proof => "proof",
        }
    }
}

/// A published (or measured) figure for a given number of aggregated signers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Point {
    pub signers: u64,
    pub param: Param,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Aggregation {
    pub id: String,
    pub label: String,
    /// English label, for the dashboard's English version.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label_en: Option<String>,
    pub family: AggFamily,
    /// Aggregate sizes, sorted by strictly increasing `signers`.
    pub points: Vec<Point>,
    /// Aggregate verification time, when published.
    pub verify: Option<Point>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Consensus {
    pub quorum_numerator: Param,
    pub quorum_denominator: Param,
    pub bls_sig_compressed_bytes: Param,
    pub bls_sig_uncompressed_bytes: Param,
    pub aggregations: BTreeMap<String, Aggregation>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct HardwareProfile {
    pub id: String,
    pub label: String,
    /// English label, for the dashboard's English version.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label_en: Option<String>,
    pub cores: Param,
    pub cpu_share_permille: Param,
    pub link_bps: Param,
    pub link_share_permille: Param,
    pub ledger_disk_bytes: Param,
}

/// All parameters of the model, validated.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ParamSet {
    pub schemes: BTreeMap<String, Scheme>,
    pub solana: Solana,
    pub consensus: Consensus,
    pub hardware: BTreeMap<String, HardwareProfile>,
}

// ---- raw file shapes -------------------------------------------------------

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawScheme {
    label: String,
    security: String,
    post_quantum: bool,
    #[serde(default)]
    address_is_pubkey: bool,
    sig_bytes: RawParam,
    pk_bytes: RawParam,
    verify_ns: Option<RawParam>,
    verify_ratio_base: Option<String>,
    verify_ratio_permille: Option<RawParam>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawSolana {
    limits: RawLimits,
    tx: RawTx,
    propagation: RawPropagation,
    storage: RawStorage,
    migration: RawMigration,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawMigration {
    chunk_message_bytes: RawParam,
    #[serde(default)]
    proof: BTreeMap<String, RawMigrationProof>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawMigrationProof {
    label: String,
    #[serde(default)]
    label_en: Option<String>,
    proof_bytes: RawParam,
    prove_ns: Option<RawParam>,
    verify_ns: Option<RawParam>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawLimits {
    legacy_tx_bytes: RawParam,
    v1_tx_bytes: RawParam,
    ipv6_min_mtu_bytes: RawParam,
    network_headers_bytes: RawParam,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawTx {
    sig_count_prefix_bytes: RawParam,
    sig_count_prefix_max_signatures: RawParam,
    v1_sig_count_prefix_bytes: RawParam,
    transfer_message_bytes: RawParam,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawPropagation {
    fanout_factor_permille: RawParam,
    coding_overhead_permille: RawParam,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawStorage {
    storage_factor_permille: RawParam,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawConsensus {
    quorum: RawQuorum,
    bls: RawBls,
    #[serde(default)]
    aggregation: BTreeMap<String, RawAggregation>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawQuorum {
    numerator: RawParam,
    denominator: RawParam,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawBls {
    sig_compressed_bytes: RawParam,
    sig_uncompressed_bytes: RawParam,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawAggregation {
    family: AggFamily,
    label: String,
    #[serde(default)]
    label_en: Option<String>,
    points: Vec<RawPoint>,
    verify: Option<RawPoint>,
}

/// A `RawParam` with a signer count. Fields are repeated rather than
/// flattened so that unknown keys stay rejected.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawPoint {
    signers: u64,
    value: u64,
    unit: Unit,
    provenance: Provenance,
    source: Option<String>,
    retrieved: String,
    status: Status,
    note: Option<String>,
}

impl RawPoint {
    fn validate(self, id: &str, unit: Unit) -> Result<Point> {
        let raw = RawParam {
            value: self.value,
            unit: self.unit,
            provenance: self.provenance,
            source: self.source,
            retrieved: self.retrieved,
            status: self.status,
            note: self.note,
        };
        Ok(Point {
            signers: self.signers,
            param: raw.validate(id, unit)?,
        })
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawProfile {
    label: String,
    #[serde(default)]
    label_en: Option<String>,
    cores: RawParam,
    cpu_share_permille: RawParam,
    link_bps: RawParam,
    link_share_permille: RawParam,
    ledger_disk_bytes: RawParam,
}

// ---- loading ---------------------------------------------------------------

fn parse<T: DeserializeOwned>(file: &str, text: &str) -> Result<T> {
    toml::from_str(text).map_err(|e| Error::ParamParse {
        file: file.to_owned(),
        message: e.to_string(),
    })
}

fn invalid(id: &str, reason: &str) -> Error {
    Error::ParamInvalid {
        id: id.to_owned(),
        reason: reason.to_owned(),
    }
}

impl ParamSet {
    /// Parses and validates the four parameter files (contents, not paths).
    pub fn from_toml(schemes: &str, solana: &str, consensus: &str, hardware: &str) -> Result<Self> {
        let set = ParamSet {
            schemes: load_schemes(schemes)?,
            solana: load_solana(solana)?,
            consensus: load_consensus(consensus)?,
            hardware: load_hardware(hardware)?,
        };
        Ok(set)
    }

    /// The repository's `params/`, embedded at compile time.
    pub fn embedded() -> Result<Self> {
        Self::from_toml(
            include_str!("../../../params/schemes.toml"),
            include_str!("../../../params/solana.toml"),
            include_str!("../../../params/consensus.toml"),
            include_str!("../../../params/hardware.toml"),
        )
    }

    pub fn scheme(&self, id: &str) -> Result<&Scheme> {
        self.schemes
            .get(id)
            .ok_or_else(|| Error::UnknownScheme(id.to_owned()))
    }

    pub fn aggregation(&self, id: &str) -> Result<&Aggregation> {
        self.consensus
            .aggregations
            .get(id)
            .ok_or_else(|| Error::UnknownConstruction(id.to_owned()))
    }

    pub fn migration_proof(&self, id: &str) -> Result<&MigrationProof> {
        self.solana
            .migration
            .proofs
            .get(id)
            .ok_or_else(|| Error::UnknownProof(id.to_owned()))
    }

    pub fn profile(&self, id: &str) -> Result<&HardwareProfile> {
        self.hardware
            .get(id)
            .ok_or_else(|| Error::UnknownProfile(id.to_owned()))
    }

    /// Every parameter of the set, for listings (journal, dashboard).
    pub fn all_params(&self) -> Vec<&Param> {
        let mut out = Vec::new();
        for s in self.schemes.values() {
            out.extend([&s.sig_bytes, &s.pk_bytes]);
            match &s.verify {
                Some(VerifyCost::Absolute { ns }) => out.push(ns),
                Some(VerifyCost::Relative { ratio_permille, .. }) => out.push(ratio_permille),
                None => {}
            }
        }
        let so = &self.solana;
        out.extend([
            &so.legacy_tx_bytes,
            &so.v1_tx_bytes,
            &so.ipv6_min_mtu_bytes,
            &so.network_headers_bytes,
            &so.sig_count_prefix_bytes,
            &so.sig_count_prefix_max_signatures,
            &so.v1_sig_count_prefix_bytes,
            &so.transfer_message_bytes,
            &so.fanout_factor_permille,
            &so.coding_overhead_permille,
            &so.storage_factor_permille,
            &so.migration.chunk_message_bytes,
        ]);
        for p in so.migration.proofs.values() {
            out.push(&p.proof_bytes);
            out.extend(p.prove_ns.iter());
            out.extend(p.verify_ns.iter());
        }
        let c = &self.consensus;
        out.extend([
            &c.quorum_numerator,
            &c.quorum_denominator,
            &c.bls_sig_compressed_bytes,
            &c.bls_sig_uncompressed_bytes,
        ]);
        for a in c.aggregations.values() {
            out.extend(a.points.iter().map(|p| &p.param));
            out.extend(a.verify.iter().map(|p| &p.param));
        }
        for h in self.hardware.values() {
            out.extend([
                &h.cores,
                &h.cpu_share_permille,
                &h.link_bps,
                &h.link_share_permille,
                &h.ledger_disk_bytes,
            ]);
        }
        out
    }
}

fn load_schemes(text: &str) -> Result<BTreeMap<String, Scheme>> {
    let raw: BTreeMap<String, RawScheme> = parse("schemes.toml", text)?;
    let mut schemes = BTreeMap::new();
    for (id, r) in raw {
        let pid = |field: &str| format!("schemes.{id}.{field}");
        let verify = match (r.verify_ns, r.verify_ratio_permille, r.verify_ratio_base) {
            (Some(ns), None, None) => Some(VerifyCost::Absolute {
                ns: ns.validate(&pid("verify_ns"), Unit::Nanoseconds)?,
            }),
            (None, Some(ratio), Some(base)) => Some(VerifyCost::Relative {
                base,
                ratio_permille: ratio.validate(&pid("verify_ratio_permille"), Unit::Permille)?,
            }),
            (None, None, None) => None,
            _ => {
                return Err(invalid(
                    &pid("verify"),
                    "give either `verify_ns`, or `verify_ratio_permille` with `verify_ratio_base`",
                ));
            }
        };
        let scheme = Scheme {
            label: r.label,
            security: r.security,
            post_quantum: r.post_quantum,
            address_is_pubkey: r.address_is_pubkey,
            sig_bytes: r.sig_bytes.validate(&pid("sig_bytes"), Unit::Bytes)?,
            pk_bytes: r.pk_bytes.validate(&pid("pk_bytes"), Unit::Bytes)?,
            verify,
            id: id.clone(),
        };
        schemes.insert(id, scheme);
    }
    for s in schemes.values() {
        if let Some(VerifyCost::Relative { base, .. }) = &s.verify {
            let base_is_absolute = matches!(
                schemes.get(base).and_then(|b| b.verify.as_ref()),
                Some(VerifyCost::Absolute { .. })
            );
            if !base_is_absolute {
                return Err(invalid(
                    &format!("schemes.{}.verify_ratio_base", s.id),
                    "the base scheme must exist and have an absolute `verify_ns`",
                ));
            }
        }
    }
    Ok(schemes)
}

fn load_migration(r: RawMigration) -> Result<Migration> {
    let mut proofs = BTreeMap::new();
    for (id, p) in r.proof {
        let pid = |field: &str| format!("solana.migration.proof.{id}.{field}");
        let optional_ns = |raw: Option<RawParam>, field: &str| -> Result<Option<Param>> {
            raw.map(|v| v.validate(&pid(field), Unit::Nanoseconds))
                .transpose()
        };
        let proof = MigrationProof {
            label: p.label,
            label_en: p.label_en,
            proof_bytes: p.proof_bytes.validate(&pid("proof_bytes"), Unit::Bytes)?,
            prove_ns: optional_ns(p.prove_ns, "prove_ns")?,
            verify_ns: optional_ns(p.verify_ns, "verify_ns")?,
            id: id.clone(),
        };
        proofs.insert(id, proof);
    }
    Ok(Migration {
        chunk_message_bytes: r
            .chunk_message_bytes
            .validate("solana.migration.chunk_message_bytes", Unit::Bytes)?,
        proofs,
    })
}

fn load_solana(text: &str) -> Result<Solana> {
    let r: RawSolana = parse("solana.toml", text)?;
    let b = Unit::Bytes;
    let m = Unit::Permille;
    Ok(Solana {
        migration: load_migration(r.migration)?,
        legacy_tx_bytes: r
            .limits
            .legacy_tx_bytes
            .validate("solana.limits.legacy_tx_bytes", b)?,
        v1_tx_bytes: r
            .limits
            .v1_tx_bytes
            .validate("solana.limits.v1_tx_bytes", b)?,
        ipv6_min_mtu_bytes: r
            .limits
            .ipv6_min_mtu_bytes
            .validate("solana.limits.ipv6_min_mtu_bytes", b)?,
        network_headers_bytes: r
            .limits
            .network_headers_bytes
            .validate("solana.limits.network_headers_bytes", b)?,
        sig_count_prefix_bytes: r
            .tx
            .sig_count_prefix_bytes
            .validate("solana.tx.sig_count_prefix_bytes", b)?,
        sig_count_prefix_max_signatures: r
            .tx
            .sig_count_prefix_max_signatures
            .validate("solana.tx.sig_count_prefix_max_signatures", Unit::Count)?,
        v1_sig_count_prefix_bytes: r
            .tx
            .v1_sig_count_prefix_bytes
            .validate("solana.tx.v1_sig_count_prefix_bytes", b)?,
        transfer_message_bytes: r
            .tx
            .transfer_message_bytes
            .validate("solana.tx.transfer_message_bytes", b)?,
        fanout_factor_permille: r
            .propagation
            .fanout_factor_permille
            .validate("solana.propagation.fanout_factor_permille", m)?,
        coding_overhead_permille: r
            .propagation
            .coding_overhead_permille
            .validate("solana.propagation.coding_overhead_permille", m)?,
        storage_factor_permille: r
            .storage
            .storage_factor_permille
            .validate("solana.storage.storage_factor_permille", m)?,
    })
}

fn load_consensus(text: &str) -> Result<Consensus> {
    let r: RawConsensus = parse("consensus.toml", text)?;
    let quorum_numerator = r
        .quorum
        .numerator
        .validate("consensus.quorum.numerator", Unit::Count)?;
    let quorum_denominator = r
        .quorum
        .denominator
        .validate("consensus.quorum.denominator", Unit::Count)?;
    if quorum_denominator.value == 0 || quorum_numerator.value >= quorum_denominator.value {
        return Err(invalid(
            "consensus.quorum",
            "the quorum fraction must satisfy numerator < denominator, with denominator > 0",
        ));
    }
    let mut aggregations = BTreeMap::new();
    for (id, a) in r.aggregation {
        let base = format!("consensus.aggregation.{id}");
        let mut points = Vec::with_capacity(a.points.len());
        for p in a.points {
            let pid = format!("{base}.points.{}", p.signers);
            points.push(p.validate(&pid, Unit::Bytes)?);
        }
        if points.is_empty() {
            return Err(invalid(&base, "at least one published point is required"));
        }
        let ordered = points[0].signers > 0
            && points
                .windows(2)
                .all(|w| w[0].signers < w[1].signers && w[0].param.value <= w[1].param.value);
        if !ordered {
            return Err(invalid(
                &base,
                "points need signers > 0, strictly increasing, with non-decreasing sizes",
            ));
        }
        let verify = match a.verify {
            Some(v) => Some(v.validate(&format!("{base}.verify"), Unit::Nanoseconds)?),
            None => None,
        };
        aggregations.insert(
            id.clone(),
            Aggregation {
                id,
                label: a.label,
                label_en: a.label_en,
                family: a.family,
                points,
                verify,
            },
        );
    }
    Ok(Consensus {
        quorum_numerator,
        quorum_denominator,
        bls_sig_compressed_bytes: r
            .bls
            .sig_compressed_bytes
            .validate("consensus.bls.sig_compressed_bytes", Unit::Bytes)?,
        bls_sig_uncompressed_bytes: r
            .bls
            .sig_uncompressed_bytes
            .validate("consensus.bls.sig_uncompressed_bytes", Unit::Bytes)?,
        aggregations,
    })
}

fn load_hardware(text: &str) -> Result<BTreeMap<String, HardwareProfile>> {
    let raw: BTreeMap<String, RawProfile> = parse("hardware.toml", text)?;
    let mut out = BTreeMap::new();
    for (id, r) in raw {
        let pid = |field: &str| format!("hardware.{id}.{field}");
        let profile = HardwareProfile {
            label: r.label,
            label_en: r.label_en,
            cores: r.cores.validate(&pid("cores"), Unit::Count)?,
            cpu_share_permille: r
                .cpu_share_permille
                .validate(&pid("cpu_share_permille"), Unit::Permille)?,
            link_bps: r.link_bps.validate(&pid("link_bps"), Unit::BitsPerSecond)?,
            link_share_permille: r
                .link_share_permille
                .validate(&pid("link_share_permille"), Unit::Permille)?,
            ledger_disk_bytes: r
                .ledger_disk_bytes
                .validate(&pid("ledger_disk_bytes"), Unit::Bytes)?,
            id: id.clone(),
        };
        for share in [&profile.cpu_share_permille, &profile.link_share_permille] {
            if share.value > 1000 {
                return Err(invalid(&share.id, "a share cannot exceed 1000 per mille"));
            }
        }
        out.insert(id, profile);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::provenance::{Provenance, Status};

    #[test]
    fn misspelled_optional_field_is_refused() {
        let broken = HARDWARE.replacen("note = ", "nota = ", 1);
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, CONSENSUS, &broken).is_err());
        let broken = CONSENSUS.replacen("signers = 4096", "signers = 4096\ntypo = 1", 1);
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, &broken, HARDWARE).is_err());
    }

    #[test]
    fn share_above_one_is_refused() {
        let broken = HARDWARE.replacen("value = 250", "value = 1250", 1);
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, CONSENSUS, &broken).is_err());
    }

    const SCHEMES: &str = include_str!("../../../params/schemes.toml");
    const SOLANA: &str = include_str!("../../../params/solana.toml");
    const CONSENSUS: &str = include_str!("../../../params/consensus.toml");
    const HARDWARE: &str = include_str!("../../../params/hardware.toml");

    fn sizes(set: &ParamSet, id: &str) -> (u64, u64) {
        let s = set.scheme(id).unwrap();
        (s.sig_bytes.value, s.pk_bytes.value)
    }

    #[test]
    fn repository_params_load() {
        let set = ParamSet::embedded().unwrap();
        assert!(set.all_params().len() > 40);
    }

    #[test]
    fn known_sizes_match_the_standards() {
        let set = ParamSet::embedded().unwrap();
        assert_eq!(sizes(&set, "ed25519"), (64, 32));
        assert_eq!(sizes(&set, "falcon-512"), (666, 897));
        assert_eq!(sizes(&set, "falcon-1024"), (1280, 1793));
        assert_eq!(sizes(&set, "ml-dsa-44"), (2420, 1312));
        assert_eq!(sizes(&set, "ml-dsa-65"), (3309, 1952));
        assert_eq!(sizes(&set, "ml-dsa-87"), (4627, 2592));
        assert_eq!(sizes(&set, "slh-dsa-128s"), (7856, 32));
    }

    #[test]
    fn solana_limit_is_mtu_minus_headers() {
        let so = ParamSet::embedded().unwrap().solana;
        assert_eq!(so.legacy_tx_bytes.value, 1232);
        assert_eq!(so.v1_tx_bytes.value, 4096);
        assert_eq!(
            so.ipv6_min_mtu_bytes.value - so.network_headers_bytes.value,
            so.legacy_tx_bytes.value
        );
    }

    #[test]
    fn every_param_has_an_id_and_a_justification() {
        let set = ParamSet::embedded().unwrap();
        for p in set.all_params() {
            assert!(!p.id.is_empty());
            match p.provenance {
                Provenance::Assumption => assert!(p.note.is_some(), "{}", p.id),
                _ => assert!(p.source.is_some(), "{}", p.id),
            }
        }
        // The standardised sizes were checked against FIPS 204/205.
        let s = set.scheme("ml-dsa-65").unwrap();
        assert_eq!(s.sig_bytes.status, Status::Verified);
    }

    #[test]
    fn param_without_provenance_is_refused() {
        let broken = SCHEMES.replacen("provenance = \"spec\"\n", "", 1);
        let err = ParamSet::from_toml(&broken, SOLANA, CONSENSUS, HARDWARE).unwrap_err();
        assert!(
            matches!(&err, Error::ParamParse { message, .. } if message.contains("provenance"))
        );
    }

    #[test]
    fn param_without_source_is_refused() {
        let broken = SOLANA.replacen(
            "source = \"https://solana.com/docs/core/transactions\"\n",
            "",
            1,
        );
        let err = ParamSet::from_toml(SCHEMES, &broken, CONSENSUS, HARDWARE).unwrap_err();
        assert!(matches!(err, Error::ParamInvalid { .. }));
    }

    #[test]
    fn unknown_status_or_provenance_is_refused() {
        let broken = HARDWARE.replacen("status = \"to_verify\"", "status = \"maybe\"", 1);
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, CONSENSUS, &broken).is_err());
        let broken = HARDWARE.replacen("\"assumption\"", "\"guess\"", 1);
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, CONSENSUS, &broken).is_err());
    }

    #[test]
    fn wrong_unit_and_negative_value_are_refused() {
        let broken = HARDWARE.replacen("unit = \"count\"", "unit = \"bytes\"", 1);
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, CONSENSUS, &broken).is_err());
        let broken = HARDWARE.replacen("value = 12", "value = -12", 1);
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, CONSENSUS, &broken).is_err());
    }

    #[test]
    fn unsorted_aggregation_points_are_refused() {
        let extra = r#"
[[aggregation.squirrel.points]]
signers = 100
value = 5
unit = "bytes"
provenance = "paper"
source = "https://example.org"
retrieved = "2026-11-13"
status = "to_verify"
"#;
        // Appending to the last table would target another construction, so
        // build a minimal file instead.
        let head = CONSENSUS.split("[aggregation.chipmunk]").next().unwrap();
        let broken = format!("{head}{extra}");
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, &broken, HARDWARE).is_err());
        assert!(ParamSet::from_toml(SCHEMES, SOLANA, head, HARDWARE).is_ok());
    }
}
