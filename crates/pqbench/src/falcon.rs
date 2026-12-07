//! Falcon (FN-DSA) with `fn-dsa`, by Thomas Pornin. FIPS 206 is not
//! published yet: the crate warns that its encodings may change.

use fn_dsa::{
    CryptoRng, DOMAIN_NONE, HASH_ID_RAW, KeyPairGenerator, KeyPairGeneratorStandard, RngCore,
    RngError, SHAKE256, SigningKey, SigningKeyStandard, VerifyingKey, VerifyingKeyStandard,
    sign_key_size, signature_size, vrfy_key_size,
};

use crate::Scheme;

/// Deterministic generator: SHAKE256 of a seed. Bench keys only.
pub struct SeededRng(SHAKE256);

impl SeededRng {
    pub fn new(seed: &[u8]) -> Self {
        let mut sh = SHAKE256::new();
        sh.inject(seed);
        sh.flip();
        Self(sh)
    }
}

impl RngCore for SeededRng {
    fn next_u32(&mut self) -> u32 {
        let mut b = [0; 4];
        self.0.extract(&mut b);
        u32::from_le_bytes(b)
    }
    fn next_u64(&mut self) -> u64 {
        let mut b = [0; 8];
        self.0.extract(&mut b);
        u64::from_le_bytes(b)
    }
    fn fill_bytes(&mut self, dest: &mut [u8]) {
        self.0.extract(dest);
    }
    fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), RngError> {
        self.0.extract(dest);
        Ok(())
    }
}

impl CryptoRng for SeededRng {}

/// Falcon with `n = 2^LOGN`: 9 for Falcon-512, 10 for Falcon-1024.
pub struct Falcon<const LOGN: u32>;

/// A decoded signing key and the generator of its signature nonces.
pub struct FalconKey {
    /// `None` if `fn-dsa` cannot decode the key it generated: every
    /// signature then comes out empty and fails verification.
    key: Option<SigningKeyStandard>,
    encoded_len: usize,
    rng: SeededRng,
}

impl<const LOGN: u32> Scheme for Falcon<LOGN> {
    type SigningKey = FalconKey;

    fn id(&self) -> &'static str {
        if LOGN == 9 {
            "falcon-512"
        } else {
            "falcon-1024"
        }
    }
    fn parameter_set(&self) -> &'static str {
        if LOGN == 9 {
            "Falcon-512 (fn-dsa, pre-FIPS 206 encoding, HASH_ID_RAW, empty context)"
        } else {
            "Falcon-1024 (fn-dsa, pre-FIPS 206 encoding, HASH_ID_RAW, empty context)"
        }
    }
    fn security_level(&self) -> &'static str {
        if LOGN == 9 { "NIST-1" } else { "NIST-5" }
    }
    fn library(&self) -> &'static str {
        "fn-dsa"
    }
    fn keygen(&self, seed: &[u8; 32]) -> (FalconKey, Vec<u8>) {
        let mut rng = SeededRng::new(seed);
        let mut sk = vec![0; sign_key_size(LOGN)];
        let mut pk = vec![0; vrfy_key_size(LOGN)];
        KeyPairGeneratorStandard::default().keygen(LOGN, &mut rng, &mut sk, &mut pk);
        let key = SigningKeyStandard::decode(&sk);
        let encoded_len = sk.len();
        (
            FalconKey {
                key,
                encoded_len,
                rng,
            },
            pk,
        )
    }
    fn signing_key_bytes(&self, sk: &FalconKey) -> usize {
        sk.encoded_len
    }
    fn sign(&self, sk: &mut FalconKey, msg: &[u8]) -> Vec<u8> {
        let mut sig = vec![0; signature_size(LOGN)];
        let signed = sk
            .key
            .as_mut()
            .and_then(|k| k.sign(&mut sk.rng, &DOMAIN_NONE, &HASH_ID_RAW, msg, &mut sig));
        if signed.is_none() {
            sig.clear();
        }
        sig
    }
    fn verify(&self, pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
        VerifyingKeyStandard::decode(pk)
            .is_some_and(|vk| vk.verify(sig, &DOMAIN_NONE, &HASH_ID_RAW, msg))
    }
}
