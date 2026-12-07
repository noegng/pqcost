//! Falcon-512 signatures aggregated by a LaBRADOR proof (Aardal et al.,
//! ePrint 2024/311), as implemented by aggregate-falcon-rs: a third-party
//! research implementation, unaudited, whose verifier is not succinct.

use aggregate_falcon::{AggregateProof, FalconInstance, PublicPair, aggregate, verify};
use pqcrypto_falcon::falcon512;
use pqcrypto_traits::sign::{DetachedSignature, PublicKey};

use crate::{Aggregator, Library, MESSAGE, Result, Signers, fail};

const ID: &str = "falcon-labrador";

pub struct FalconLabrador;

pub struct FalconSigners {
    instances: Vec<FalconInstance>,
    pairs: Vec<PublicPair>,
}

impl Aggregator for FalconLabrador {
    type Signers = FalconSigners;

    fn id(&self) -> &'static str {
        ID
    }
    fn family(&self) -> &'static str {
        "proof"
    }
    fn scheme(&self) -> &'static str {
        "Falcon-512"
    }
    fn library(&self) -> Library {
        Library {
            name: "aggregate-falcon-rs",
            repo: "https://github.com/partylikeits1983/aggregate-falcon-rs",
            commit: "c2e8e866d9fdec5a3f46e4f4ecb0079d588b5a76",
        }
    }
    fn settings(&self) -> serde_json::Value {
        serde_json::json!({
            "falcon": "Falcon-512 round 3 (pqcrypto-falcon 0.4.1, PQClean), fresh random keys",
            "proof_encoding": "bincode, per-signature 40-byte salts included",
        })
    }
    fn notes(&self, _n: usize) -> Vec<String> {
        vec![
            "Third-party research implementation, not audited; its README lists loose recursive norm bounds as unresolved.".into(),
            "Verification is not succinct: it rebuilds the Falcon relation, so it grows with n.".into(),
            "Memory limits n: the implementation's own README reports failure at n = 512.".into(),
        ]
    }

    fn signers(&self, n: usize) -> Result<Signers<FalconSigners>> {
        let mut instances = Vec::with_capacity(n);
        let mut pairs = Vec::with_capacity(n);
        for i in 0..n {
            // Ephemeral test keys (CLAUDE.md §9); PQClean draws them from the OS.
            let (pk, sk) = falcon512::keypair();
            let sig = falcon512::detached_sign(&MESSAGE, &sk);
            if falcon512::verify_detached_signature(&sig, &MESSAGE, &pk).is_err() {
                return Err(fail(ID, format!("signature {i} does not verify")));
            }
            let (pk, sig) = (pk.as_bytes().to_vec(), sig.as_bytes().to_vec());
            pairs.push((pk.clone(), MESSAGE.to_vec()));
            instances.push(FalconInstance {
                public_key: pk,
                message: MESSAGE.to_vec(),
                signature: sig,
            });
        }
        Ok(Signers {
            distinct: n,
            signers: FalconSigners { instances, pairs },
        })
    }

    fn aggregate(&self, s: &FalconSigners) -> Result<Vec<u8>> {
        let proof = aggregate(&s.instances).map_err(|e| fail(ID, e))?;
        bincode::serialize(&proof).map_err(|e| fail(ID, e))
    }

    fn verify(&self, s: &FalconSigners, aggregate: &[u8]) -> bool {
        bincode::deserialize::<AggregateProof>(aggregate)
            .is_ok_and(|proof| verify(&s.pairs, &proof).is_ok())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_aggregate_round_trips() {
        crate::tests::round_trip(&FalconLabrador, 4);
    }
}
