//! `pqcost-core`: cost model of post-quantum signatures for high-throughput
//! blockchains (PRD §7).
//!
//! Pure library: no I/O, no clock, no threads, no `unsafe`. It compiles to
//! `wasm32-unknown-unknown` and is the single implementation of the model.
//! Every number comes from `params/*.toml` with its provenance, and every
//! result carries the [`provenance::Trace`] of the parameters it used.

pub mod api;
pub mod error;
mod math;
pub mod measured;
pub mod measured_agg;
pub mod migration;
pub mod params;
pub mod provenance;
pub mod qc;
pub mod replay;
pub mod saturation;
pub mod state;
pub mod throughput;
pub mod tx;

pub use api::{
    API_VERSION, AggregationValidationRequest, Evaluation, MigrationRequest, ReplayRequest,
    Request, ValidationRequest, aggregation_validation_json, catalog_json, evaluate, evaluate_json,
    evaluate_migration, evaluate_replay, migration_json, replay_json, state_json, validation_json,
};
pub use error::{Error, Result};
pub use params::ParamSet;
