//! leanXMSS signatures aggregated by leanVM, a hash-based zkVM (formerly
//! leanMultisig): one proof that every signature verifies.

use aggregation::{AggregateProof, OutputClaims, aggregate, signers_cache};
use claims::AggregateClaims;
use experimental_dispatch::ExperimentalProver;
use isa::Prover;
use lean_xmss::{LeanXmssPublicKey, LeanXmssSignature, Message};

use crate::{Aggregator, Library, Result, Signers, fail};

const ID: &str = "leanvm-xmss";

pub struct LeanVm {
    /// WHIR code rate `2^-log_inv_rate`: 1 is the rate of the `paper`
    /// parameter, 2 that of leanVM's README headline.
    pub log_inv_rate: usize,
    /// Trades proving time for lower peak memory.
    pub low_memory: bool,
}

pub struct LeanVmSigners {
    raw: Vec<(LeanXmssPublicKey, Message, LeanXmssSignature)>,
}

impl LeanVm {
    pub fn new(log_inv_rate: usize, low_memory: bool) -> Self {
        ExperimentalProver::set_low_memory(low_memory);
        ExperimentalProver::init();
        Self {
            log_inv_rate,
            low_memory,
        }
    }
}

impl Aggregator for LeanVm {
    type Signers = LeanVmSigners;

    fn id(&self) -> &'static str {
        ID
    }
    fn family(&self) -> &'static str {
        "proof"
    }
    fn scheme(&self) -> &'static str {
        "leanXMSS"
    }
    fn library(&self) -> Library {
        Library {
            name: "leanVM",
            repo: "https://github.com/leanEthereum/leanVM",
            commit: "4c68f7e51c1c7b2e2db780760c17c357a04300ca",
        }
    }
    fn settings(&self) -> serde_json::Value {
        serde_json::json!({
            "prover": "experimental",
            "log_inv_rate": self.log_inv_rate,
            "low_memory": self.low_memory,
            "cpu_tiers": false,
        })
    }
    fn notes(&self, _n: usize) -> Vec<String> {
        vec![
            "leanXMSS parameters are not final (leanVM README).".into(),
            "Keys pruned to 16 leaf indices, as leanVM's benchmark signers: the full key is too slow to generate; signatures and verification are unchanged.".into(),
        ]
    }

    fn signers(&self, n: usize) -> Result<Signers<LeanVmSigners>> {
        // Distinct keys, generated once and cached on disk by leanVM, each
        // checked when loaded.
        let raw = signers_cache::get_signers::<ExperimentalProver>(n);
        if raw.len() != n || raw.iter().any(|(_, m, _)| m != &signers_cache::message()) {
            return Err(fail(ID, "leanVM returned an unexpected signer set"));
        }
        Ok(Signers {
            distinct: n,
            signers: LeanVmSigners { raw },
        })
    }

    fn aggregate(&self, s: &LeanVmSigners) -> Result<Vec<u8>> {
        let (_, proof, _) = aggregate::<ExperimentalProver>(
            &[],
            s.raw.clone(),
            Vec::new(),
            None,
            OutputClaims::All,
            self.log_inv_rate,
        )
        .map_err(|e| fail(ID, e))?;
        Ok(proof.to_bytes())
    }

    fn verify(&self, s: &LeanVmSigners, aggregate: &[u8]) -> bool {
        let Some(proof) = AggregateProof::from_bytes(aggregate) else {
            return false;
        };
        // What the verifier knows: each key and the message, sorted and
        // deduplicated as the statement requires.
        let mut lean_xmss: Vec<_> = s.raw.iter().map(|(pk, m, _)| (*pk, *m)).collect();
        lean_xmss.sort();
        lean_xmss.dedup();
        proof.verify(&AggregateClaims {
            lean_xmss,
            ..AggregateClaims::default()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_aggregate_round_trips() {
        crate::tests::round_trip(&LeanVm::new(1, false), 4);
    }
}
