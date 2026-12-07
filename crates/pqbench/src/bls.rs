//! BLS12-381 with `blst`, signatures in G2 (the minimal-pubkey-size variant
//! of Ethereum and Alpenglow), proof-of-possession ciphersuite.

use blst::BLST_ERROR;
use blst::min_pk::{AggregateSignature, PublicKey, SecretKey, Signature};

use crate::Scheme;

/// Domain separation tag of Ethereum's consensus specs.
pub const DST: &[u8] = b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_";

pub struct Bls;

/// `None` when `blst` refuses the seed (it needs at least 32 bytes, which
/// the bench always gives).
fn secret(seed: &[u8]) -> Option<SecretKey> {
    SecretKey::key_gen(seed, &[]).ok()
}

impl Scheme for Bls {
    type SigningKey = Option<SecretKey>;

    fn id(&self) -> &'static str {
        "bls12-381"
    }
    fn parameter_set(&self) -> &'static str {
        "BLS12-381 min_pk (signature in G2), proof-of-possession DST"
    }
    fn security_level(&self) -> &'static str {
        "classical-128"
    }
    fn library(&self) -> &'static str {
        "blst"
    }
    fn keygen(&self, seed: &[u8; 32]) -> (Option<SecretKey>, Vec<u8>) {
        let sk = secret(seed);
        let pk = sk
            .as_ref()
            .map(|s| s.sk_to_pk().compress().to_vec())
            .unwrap_or_default();
        (sk, pk)
    }
    fn signing_key_bytes(&self, sk: &Option<SecretKey>) -> usize {
        sk.as_ref().map_or(0, |s| s.to_bytes().len())
    }
    fn sign(&self, sk: &mut Option<SecretKey>, msg: &[u8]) -> Vec<u8> {
        sk.as_ref()
            .map(|s| s.sign(msg, DST, &[]).compress().to_vec())
            .unwrap_or_default()
    }
    fn verify(&self, pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        let (Ok(pk), Ok(sig)) = (PublicKey::uncompress(pk), Signature::uncompress(sig)) else {
            return false;
        };
        // Signature subgroup check on (it arrives from the network); public
        // key check off: keys are validated once, at registration, as in
        // Ethereum and as `fast_aggregate_verify` assumes below.
        sig.verify(true, msg, DST, &[], &pk, false) == BLST_ERROR::BLST_SUCCESS
    }
}

/// `n` validators signing the same message, as in a quorum certificate.
pub struct Committee {
    pub public_keys: Vec<PublicKey>,
    pub signatures: Vec<Signature>,
}

impl Committee {
    pub fn new(n: usize, msg: &[u8]) -> Self {
        let keys: Vec<SecretKey> = (0..n)
            .filter_map(|i| {
                let mut seed = crate::SEED;
                seed[..8].copy_from_slice(&(i as u64).to_le_bytes());
                secret(&seed)
            })
            .collect();
        Self {
            public_keys: keys.iter().map(SecretKey::sk_to_pk).collect(),
            signatures: keys.iter().map(|k| k.sign(msg, DST, &[])).collect(),
        }
    }

    /// Aggregate signature, compressed (96 bytes whatever `n`).
    pub fn aggregate(&self) -> Vec<u8> {
        let sigs: Vec<&Signature> = self.signatures.iter().collect();
        AggregateSignature::aggregate(&sigs, true)
            .map(|a| a.to_signature().compress().to_vec())
            .unwrap_or_default()
    }

    /// Checks an aggregate against the committee's keys (`FastAggregateVerify`).
    pub fn verify(&self, msg: &[u8], aggregate: &[u8]) -> bool {
        let Ok(sig) = Signature::uncompress(aggregate) else {
            return false;
        };
        let pks: Vec<&PublicKey> = self.public_keys.iter().collect();
        sig.fast_aggregate_verify(true, msg, DST, &pks) == BLST_ERROR::BLST_SUCCESS
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn a_committee_aggregate_verifies_and_stays_96_bytes() {
        let msg = crate::message(150);
        let c = Committee::new(100, &msg);
        assert_eq!(c.public_keys.len(), 100);
        let agg = c.aggregate();
        assert_eq!(agg.len(), 96);
        assert!(c.verify(&msg, &agg));
        let mut other = msg.clone();
        other[0] ^= 1;
        assert!(!c.verify(&other, &agg));
    }
}
