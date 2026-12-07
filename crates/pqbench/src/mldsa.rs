//! ML-DSA (FIPS 204) with RustCrypto `ml-dsa`, deterministic signing with an
//! empty context (the crate's `Signer`).

use std::marker::PhantomData;

use ml_dsa::{
    EncodedSignature, EncodedVerifyingKey, Keypair, MlDsaParams, Seed, Signature, Signer,
    SigningKey, Verifier, VerifyingKey,
};

use crate::Scheme;

pub struct MlDsa<P> {
    id: &'static str,
    level: &'static str,
    params: PhantomData<P>,
}

impl<P> MlDsa<P> {
    pub const fn new(id: &'static str, level: &'static str) -> Self {
        Self {
            id,
            level,
            params: PhantomData,
        }
    }
}

impl<P: MlDsaParams> Scheme for MlDsa<P> {
    type SigningKey = SigningKey<P>;

    fn id(&self) -> &'static str {
        self.id
    }
    fn parameter_set(&self) -> &'static str {
        match self.id {
            "ml-dsa-44" => "ML-DSA-44 (FIPS 204, deterministic, empty context)",
            "ml-dsa-65" => "ML-DSA-65 (FIPS 204, deterministic, empty context)",
            _ => "ML-DSA-87 (FIPS 204, deterministic, empty context)",
        }
    }
    fn security_level(&self) -> &'static str {
        self.level
    }
    fn library(&self) -> &'static str {
        "ml-dsa"
    }
    fn keygen(&self, seed: &[u8; 32]) -> (SigningKey<P>, Vec<u8>) {
        let sk = SigningKey::<P>::from_seed(&Seed::from(*seed));
        let pk = sk.verifying_key().encode().to_vec();
        (sk, pk)
    }
    // The expanded encoding of FIPS 204 (skEncode), deprecated by the crate
    // in favour of the 32-byte seed but the size the standard specifies.
    #[allow(deprecated)]
    fn signing_key_bytes(&self, sk: &SigningKey<P>) -> usize {
        sk.expanded_key().to_expanded().len()
    }
    fn sign(&self, sk: &mut SigningKey<P>, msg: &[u8]) -> Vec<u8> {
        sk.sign(msg).encode().to_vec()
    }
    fn verify(&self, pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        let (Ok(pk), Ok(sig)) = (
            EncodedVerifyingKey::<P>::try_from(pk),
            EncodedSignature::<P>::try_from(sig),
        ) else {
            return false;
        };
        let Some(sig) = Signature::<P>::decode(&sig) else {
            return false;
        };
        VerifyingKey::<P>::decode(&pk).verify(msg, &sig).is_ok()
    }
}
