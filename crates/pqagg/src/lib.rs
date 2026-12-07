//! `pqagg`: post-quantum signature aggregation behind one trait (FR-50 to
//! FR-52). One module per construction; each pins a research implementation
//! on a commit (see `Cargo.toml`).
//!
//! Every construction aggregates `n` signatures of one message, as a quorum
//! certificate does, and is verified from the encoded aggregate and the
//! public data only (keys and message).

pub mod falcon_labrador;
pub mod leanvm;
pub mod lemur;

/// The message Lemur and Falcon signers sign (a stand-in for a block hash);
/// leanVM's cached signers sign leanVM's own benchmark message.
pub const MESSAGE: [u8; 32] = *b"pqcost aggregation benchmark msg";

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("{construction}: {reason}")]
    Library {
        construction: &'static str,
        reason: String,
    },
    #[error("signer cache {path}: {source}")]
    Cache {
        path: String,
        source: std::io::Error,
    },
}

pub type Result<T> = std::result::Result<T, Error>;

/// The research implementation measured, pinned on a commit.
#[derive(Debug, Clone, Copy)]
pub struct Library {
    pub name: &'static str,
    pub repo: &'static str,
    pub commit: &'static str,
}

/// Signatures ready to aggregate, and how many distinct signers they come
/// from (fewer than `n` when a construction's key generation is too slow
/// and signers are replicated, as Lemur's own benchmark does).
pub struct Signers<S> {
    pub signers: S,
    pub distinct: usize,
}

pub trait Aggregator {
    /// Keys, signatures and whatever public data verification needs.
    type Signers;

    /// Identifier of the construction in `params/consensus.toml`, or of the
    /// measured variant when the model has none.
    fn id(&self) -> &'static str;
    /// Family, as in `params/consensus.toml`.
    fn family(&self) -> &'static str;
    /// Signature scheme aggregated.
    fn scheme(&self) -> &'static str;
    fn library(&self) -> Library;
    /// Settings of the run (rate, prover, profile), recorded in the JSON.
    fn settings(&self) -> serde_json::Value;
    /// Known limits of the measurement, in plain words, recorded in the JSON.
    fn notes(&self, n: usize) -> Vec<String>;
    /// `n` signatures of one message, each checked on its own.
    fn signers(&self, n: usize) -> Result<Signers<Self::Signers>>;
    /// The encoded aggregate of all of them.
    fn aggregate(&self, signers: &Self::Signers) -> Result<Vec<u8>>;
    /// `false` for any aggregate that does not decode or does not verify.
    fn verify(&self, signers: &Self::Signers, aggregate: &[u8]) -> bool;
}

/// `construction` failed for `reason`.
fn fail(construction: &'static str, reason: impl std::fmt::Debug) -> Error {
    Error::Library {
        construction,
        reason: format!("{reason:?}"),
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::Aggregator;

    /// A small aggregate verifies, and so does nothing else: one flipped
    /// byte anywhere is refused.
    pub fn round_trip<A: Aggregator>(a: &A, n: usize) {
        let s = a.signers(n).unwrap();
        assert!(s.distinct >= 1 && s.distinct <= n);
        let agg = a.aggregate(&s.signers).unwrap();
        assert!(a.verify(&s.signers, &agg), "{} aggregate verifies", a.id());
        for at in [0, agg.len() / 2, agg.len() - 1] {
            let mut bad = agg.clone();
            bad[at] ^= 0x01;
            assert!(!a.verify(&s.signers, &bad), "{}: byte {at} flipped", a.id());
        }
        assert!(!a.verify(&s.signers, &agg[..agg.len() - 1]), "truncated");
    }
}
