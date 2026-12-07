//! SLH-DSA (FIPS 205) with RustCrypto `slh-dsa`, SHAKE variants,
//! deterministic signing (the crate's `Signer`).

use std::marker::PhantomData;

use slh_dsa::signature::{Keypair, Signer, Verifier};
use slh_dsa::{ParameterSet, Signature, SigningKey, VerifyingKey};

use fn_dsa::RngCore;

use crate::Scheme;

pub struct SlhDsa<P> {
    id: &'static str,
    params: PhantomData<P>,
}

impl<P> SlhDsa<P> {
    pub const fn new(id: &'static str) -> Self {
        Self {
            id,
            params: PhantomData,
        }
    }
}

impl<P: ParameterSet> Scheme for SlhDsa<P> {
    type SigningKey = SigningKey<P>;

    fn id(&self) -> &'static str {
        self.id
    }
    fn parameter_set(&self) -> &'static str {
        P::NAME
    }
    fn security_level(&self) -> &'static str {
        "NIST-1"
    }
    fn library(&self) -> &'static str {
        "slh-dsa"
    }
    fn keygen(&self, seed: &[u8; 32]) -> (SigningKey<P>, Vec<u8>) {
        // FIPS 205 slh_keygen_internal: three independent n-byte seeds, drawn
        // from SHAKE256 of the bench seed. n = 16: this module is used for
        // the 128-bit parameter sets only (`slh_keygen_internal` would panic
        // on another length).
        let n = 16;
        let mut seeds = [0u8; 48];
        crate::falcon::SeededRng::new(seed).fill_bytes(&mut seeds);
        let sk =
            SigningKey::<P>::slh_keygen_internal(&seeds[..n], &seeds[n..2 * n], &seeds[2 * n..]);
        let pk = sk.verifying_key().to_vec();
        (sk, pk)
    }
    fn signing_key_bytes(&self, sk: &SigningKey<P>) -> usize {
        sk.to_vec().len()
    }
    fn sign(&self, sk: &mut SigningKey<P>, msg: &[u8]) -> Vec<u8> {
        sk.sign(msg).to_vec()
    }
    fn verify(&self, pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        let (Ok(pk), Ok(sig)) = (
            VerifyingKey::<P>::try_from(pk),
            Signature::<P>::try_from(sig),
        ) else {
            return false;
        };
        pk.verify(msg, &sig).is_ok()
    }
}
