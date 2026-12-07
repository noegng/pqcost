//! Stable JSON-in / JSON-out API (FR-06), the only surface the dashboard uses.
//!
//! Byte counts are JSON integers and may exceed 2^53 for extreme inputs:
//! JavaScript callers must parse them accordingly.

use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::migration::{MigrationInput, MigrationResult, migration};
use crate::params::ParamSet;
use crate::qc::{QcResult, QcSpec, qc_size};
use crate::replay::{ReplayInput, ReplayResult, replay};
use crate::saturation::{HardwareSpec, Saturation, resolve_hardware, saturation};
use crate::state::ProtocolState;
use crate::throughput::{Bandwidth, Cpu, Ledger, bandwidth, cpu, ledger};
use crate::tx::{TxInput, TxResult, tx_size};

/// Bumped on any breaking change of the request or response shape.
pub const API_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub api_version: u32,
    pub tx: TxInput,
    pub tps: u64,
    pub retention_days: u64,
    pub validators: u64,
    pub qc: QcSpec,
    pub hardware: HardwareSpec,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Evaluation {
    pub tx: TxResult,
    pub bandwidth: Bandwidth,
    pub ledger: Ledger,
    pub cpu: Cpu,
    pub qc: QcResult,
    pub saturation: Saturation,
}

/// Runs the whole model on one scenario.
pub fn evaluate(params: &ParamSet, req: &Request) -> Result<Evaluation> {
    check_version(req.api_version)?;
    let tx = tx_size(params, &req.tx)?;
    let hardware = resolve_hardware(params, &req.hardware)?;
    Ok(Evaluation {
        bandwidth: bandwidth(params, req.tps, &tx)?,
        ledger: ledger(params, req.tps, req.retention_days, &tx)?,
        cpu: cpu(params, req.tps, req.tx.signers, &req.tx.signature)?,
        qc: qc_size(params, &req.qc, req.validators)?,
        saturation: saturation(params, &tx, &req.tx.signature, req.retention_days, hardware)?,
        tx,
    })
}

/// Request of the account migration entry point (FR-07), kept apart from
/// [`Request`] so that `evaluate` and its response shape stay unchanged.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MigrationRequest {
    pub api_version: u32,
    pub migration: MigrationInput,
}

fn check_version(version: u32) -> Result<()> {
    if version == API_VERSION {
        Ok(())
    } else {
        Err(Error::Request(format!(
            "unsupported api_version {version} (this build speaks {API_VERSION})"
        )))
    }
}

/// Request of [`replay_json`]: a replay sample and the variants to apply.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReplayRequest {
    pub api_version: u32,
    pub replay: ReplayInput,
}

/// Replays real transactions under each signature variant (FR-42).
pub fn evaluate_replay(params: &ParamSet, req: &ReplayRequest) -> Result<ReplayResult> {
    check_version(req.api_version)?;
    replay(params, &req.replay)
}

/// Runs the migration model (FR-07).
pub fn evaluate_migration(params: &ParamSet, req: &MigrationRequest) -> Result<MigrationResult> {
    check_version(req.api_version)?;
    migration(params, &req.migration)
}

fn embedded() -> Result<&'static ParamSet> {
    static PARAMS: OnceLock<Result<ParamSet>> = OnceLock::new();
    PARAMS
        .get_or_init(ParamSet::embedded)
        .as_ref()
        .map_err(Clone::clone)
}

fn embedded_state() -> Result<&'static ProtocolState> {
    static STATE: OnceLock<Result<ProtocolState>> = OnceLock::new();
    STATE
        .get_or_init(|| embedded().and_then(ProtocolState::embedded))
        .as_ref()
        .map_err(Clone::clone)
}

#[derive(Serialize)]
struct ErrorBody {
    kind: &'static str,
    message: String,
}

#[derive(Serialize)]
struct Envelope<T: Serialize> {
    api_version: u32,
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<ErrorBody>,
}

fn kind(e: &Error) -> &'static str {
    match e {
        Error::ParamParse { .. } | Error::ParamInvalid { .. } => "params",
        Error::UnknownScheme(_)
        | Error::UnknownConstruction(_)
        | Error::UnknownProof(_)
        | Error::UnknownProfile(_) => "unknown_id",
        Error::FamilyMismatch { .. } | Error::InvalidInput(_) => "invalid_input",
        Error::StateInvalid { .. } => "state",
        Error::Overflow(_) => "overflow",
        Error::Request(_) => "request",
    }
}

fn respond<T: Serialize>(outcome: Result<T>) -> String {
    let envelope = match outcome {
        Ok(result) => Envelope {
            api_version: API_VERSION,
            ok: true,
            result: Some(result),
            error: None,
        },
        Err(e) => Envelope {
            api_version: API_VERSION,
            ok: false,
            result: None,
            error: Some(ErrorBody {
                kind: kind(&e),
                message: e.to_string(),
            }),
        },
    };
    serde_json::to_string(&envelope).unwrap_or_else(|_| {
        format!(
            r#"{{"api_version":{API_VERSION},"ok":false,"error":{{"kind":"internal","message":"serialization failed"}}}}"#
        )
    })
}

/// Evaluates a JSON [`Request`] against the embedded parameters and returns a
/// JSON envelope: `{"api_version", "ok", "result" | "error"}`. Never panics.
pub fn evaluate_json(request: &str) -> String {
    respond(embedded().and_then(|params| {
        let req: Request =
            serde_json::from_str(request).map_err(|e| Error::Request(e.to_string()))?;
        evaluate(params, &req)
    }))
}

/// Evaluates a JSON [`MigrationRequest`]; same envelope as [`evaluate_json`].
pub fn migration_json(request: &str) -> String {
    respond(embedded().and_then(|params| {
        let req: MigrationRequest =
            serde_json::from_str(request).map_err(|e| Error::Request(e.to_string()))?;
        evaluate_migration(params, &req)
    }))
}

/// Evaluates a JSON [`ReplayRequest`]; same envelope as [`evaluate_json`].
pub fn replay_json(request: &str) -> String {
    respond(embedded().and_then(|params| {
        let req: ReplayRequest =
            serde_json::from_str(request).map_err(|e| Error::Request(e.to_string()))?;
        evaluate_replay(params, &req)
    }))
}

/// State of the protocols (FR-15 to FR-18): measures with their sources and
/// status, and the showcases already evaluated by the model.
pub fn state_json() -> String {
    respond(embedded_state())
}

/// All parameters with their provenance, for the dashboard's selectors,
/// badges and source links.
pub fn catalog_json() -> String {
    respond(embedded())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn request() -> Value {
        json!({
            "api_version": 1,
            "tx": {"signers": 1, "signature": [{"scheme": "falcon-512"}]},
            "tps": 3000,
            "retention_days": 2,
            "validators": 1000,
            "qc": {"family": "individual", "scheme": "falcon-512"},
            "hardware": {"profile": "reference"}
        })
    }

    fn call(req: &Value) -> Value {
        serde_json::from_str(&evaluate_json(&req.to_string())).unwrap()
    }

    #[test]
    fn round_trip() {
        let out = call(&request());
        assert_eq!(out["ok"], true);
        assert_eq!(out["api_version"], 1);
        let r = &out["result"];
        assert_eq!(r["tx"]["total_bytes"], 1714);
        assert_eq!(r["tx"]["legacy"]["fits"], false);
        assert_eq!(r["qc"]["total_bytes"], 444_347);
        assert_eq!(r["saturation"]["limiting"], "disk");
        assert_eq!(r["saturation"]["disk"]["status"], "limit");
        assert_eq!(r["tx"]["trace"]["weakest"], "spec");
        assert!(r["tx"]["trace"]["params"][0]["source"].is_string());
    }

    #[test]
    fn errors_are_serialized_not_panics() {
        for (bad, kind) in [
            ("not json".to_owned(), "request"),
            ("{}".to_owned(), "request"),
            (
                {
                    let mut r = request();
                    r["api_version"] = json!(2);
                    r.to_string()
                },
                "request",
            ),
            (
                {
                    let mut r = request();
                    r["tx"]["signature"][0]["scheme"] = json!("rsa");
                    r.to_string()
                },
                "unknown_id",
            ),
            (
                {
                    let mut r = request();
                    r["validators"] = json!(0);
                    r.to_string()
                },
                "invalid_input",
            ),
            (
                {
                    let mut r = request();
                    r["tps"] = json!(u64::MAX);
                    r.to_string()
                },
                "overflow",
            ),
            (
                {
                    let mut r = request();
                    r["typo"] = json!(1);
                    r.to_string()
                },
                "request",
            ),
        ] {
            let out: Value = serde_json::from_str(&evaluate_json(&bad)).unwrap();
            assert_eq!(out["ok"], false, "{bad}");
            assert_eq!(out["error"]["kind"], kind, "{bad}");
        }
    }

    #[test]
    fn bls_encoding_must_be_explicit() {
        let mut r = request();
        r["qc"] = json!({"family": "bls"});
        assert_eq!(call(&r)["ok"], false);
        r["qc"] = json!({"family": "bls", "encoding": "compressed"});
        assert_eq!(call(&r)["result"]["qc"]["total_bytes"], 221);
    }

    #[test]
    fn state_lists_measures_and_evaluated_showcases() {
        let out: Value = serde_json::from_str(&state_json()).unwrap();
        assert_eq!(out["ok"], true);
        let r = &out["result"];
        let v1 = r["measures"]
            .as_array()
            .unwrap()
            .iter()
            .find(|m| m["id"] == "solana-v1-tx-4096")
            .unwrap();
        assert_eq!(v1["level"], "production");
        assert_eq!(v1["status"], "read");
        assert_eq!(v1["since"], "2026-09-15");
        let qc = &r["showcases"]["quorum-certificate"]["variants"];
        assert_eq!(qc[0]["result"]["qc"]["total_bytes"], 221);
        assert_eq!(qc[2]["result"]["qc"]["total_bytes"], 444_347);
    }

    #[test]
    fn migration_entry_point_round_trips_and_rejects() {
        let req = json!({
            "api_version": 1,
            "migration": {
                "proof": "anza-seed-proof",
                "target_scheme": "falcon-512",
                "chunk_signature": [{"scheme": "ed25519"}],
                "accounts": 10, "tps": 3000, "reserved_share_permille": 100
            }
        });
        let out: Value = serde_json::from_str(&migration_json(&req.to_string())).unwrap();
        assert_eq!(out["ok"], true);
        assert_eq!(out["result"]["v1"]["txs_per_account"], 104);
        let mut bad = req.clone();
        bad["migration"]["proof"] = json!("nope");
        let out: Value = serde_json::from_str(&migration_json(&bad.to_string())).unwrap();
        assert_eq!(out["error"]["kind"], "unknown_id");
        let mut bad = req;
        bad["api_version"] = json!(2);
        let out: Value = serde_json::from_str(&migration_json(&bad.to_string())).unwrap();
        assert_eq!(out["error"]["kind"], "request");
    }

    #[test]
    fn catalog_lists_schemes_with_provenance() {
        let out: Value = serde_json::from_str(&catalog_json()).unwrap();
        assert_eq!(out["ok"], true);
        let falcon = &out["result"]["schemes"]["falcon-512"];
        assert_eq!(falcon["sig_bytes"]["value"], 666);
        assert_eq!(falcon["sig_bytes"]["provenance"], "spec");
        assert_eq!(falcon["sig_bytes"]["status"], "verified");
        assert_eq!(
            out["result"]["consensus"]["aggregations"]["lemur"]["points"][0]["signers"],
            1_048_576
        );
    }
}
