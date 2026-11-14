//! Typed errors of the cost model.

use thiserror::Error;

/// Every way a parameter load or a model evaluation can fail.
#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum Error {
    /// A `params/*.toml` file is not valid TOML or misses a mandatory field
    /// (a parameter without `provenance` ends up here).
    #[error("parameter file `{file}` rejected: {message}")]
    ParamParse { file: String, message: String },

    /// A parameter parsed but violates a provenance rule.
    #[error("parameter `{id}` rejected: {reason}")]
    ParamInvalid { id: String, reason: String },

    #[error("unknown signature scheme `{0}`")]
    UnknownScheme(String),

    #[error("unknown aggregation construction `{0}`")]
    UnknownConstruction(String),

    #[error("unknown migration proof `{0}`")]
    UnknownProof(String),

    #[error("unknown hardware profile `{0}`")]
    UnknownProfile(String),

    #[error("construction `{construction}` belongs to family `{actual}`, not `{expected}`")]
    FamilyMismatch {
        construction: String,
        expected: &'static str,
        actual: &'static str,
    },

    #[error("invalid input: {0}")]
    InvalidInput(String),

    /// An entry of `params/protocol_state.toml` breaks a rule.
    #[error("protocol state entry `{id}` rejected: {reason}")]
    StateInvalid { id: String, reason: String },

    #[error("integer overflow while computing {0}")]
    Overflow(&'static str),

    #[error("invalid request: {0}")]
    Request(String),
}

pub type Result<T> = std::result::Result<T, Error>;
