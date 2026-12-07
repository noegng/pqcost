//! Ed25519 with `ed25519-dalek`, the library of the Solana ecosystem.
//! Verification uses `verify_strict`, as `solana-signature` 3.4.1 does
//! (`Signature::verify_verbose`).

use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};

use crate::Scheme;

pub struct Ed25519;

impl Scheme for Ed25519 {
    type SigningKey = SigningKey;

    fn id(&self) -> &'static str {
        "ed25519"
    }
    fn parameter_set(&self) -> &'static str {
        "Ed25519 (RFC 8032), verify_strict as solana-signature 3.4.1"
    }
    fn security_level(&self) -> &'static str {
        // Classical 128-bit security; no NIST post-quantum category.
        "classical-128"
    }
    fn library(&self) -> &'static str {
        "ed25519-dalek"
    }
    fn keygen(&self, seed: &[u8; 32]) -> (SigningKey, Vec<u8>) {
        let sk = SigningKey::from_bytes(seed);
        let pk = sk.verifying_key().to_bytes().to_vec();
        (sk, pk)
    }
    fn signing_key_bytes(&self, sk: &SigningKey) -> usize {
        sk.to_bytes().len()
    }
    fn sign(&self, sk: &mut SigningKey, msg: &[u8]) -> Vec<u8> {
        sk.sign(msg).to_bytes().to_vec()
    }
    fn verify(&self, pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        let (Ok(pk), Ok(sig)) = (<&[u8; 32]>::try_from(pk), Signature::from_slice(sig)) else {
            return false;
        };
        VerifyingKey::from_bytes(pk).is_ok_and(|vk| vk.verify_strict(msg, &sig).is_ok())
    }
}
