//! `pqbench` (PRD §9.3): real signature schemes behind one interface, so the
//! benchmarks and the export treat them alike (PRD §6.1).
//!
//! Keys are derived from a fixed 32-byte seed: runs are reproducible and no
//! real key is ever used (CLAUDE.md §9). Verification takes the public key
//! and the signature as bytes, as a validator receives them in a
//! transaction, so decoding them is part of the measured time. Signing uses
//! a decoded key, as a wallet keeps it.

pub mod bls;
pub mod ed25519;
pub mod falcon;
pub mod mldsa;
pub mod slhdsa;

/// A signature scheme as measured by the bench.
pub trait Scheme {
    /// Decoded signing key, ready to sign.
    type SigningKey;

    /// Identifier of the scheme in `params/schemes.toml` (or of the
    /// measured variant when the model has none).
    fn id(&self) -> &'static str;
    /// Exact parameter set and variant measured, e.g. `SLH-DSA-SHAKE-128s`.
    fn parameter_set(&self) -> &'static str;
    /// NIST security category, e.g. `NIST-1`.
    fn security_level(&self) -> &'static str;
    /// Crate measured; its exact version is read from `Cargo.lock`.
    fn library(&self) -> &'static str;
    /// Key pair from a 32-byte seed: the signing key and the encoded
    /// public key.
    fn keygen(&self, seed: &[u8; 32]) -> (Self::SigningKey, Vec<u8>);
    /// Size of the encoded signing key.
    fn signing_key_bytes(&self, sk: &Self::SigningKey) -> usize;
    fn sign(&self, sk: &mut Self::SigningKey, msg: &[u8]) -> Vec<u8>;
    /// `false` for any malformed key or signature, never a panic.
    fn verify(&self, pk: &[u8], msg: &[u8], sig: &[u8]) -> bool;
}

/// Calls the generic function `$f` on every scheme of FR-20, in display
/// order, after any leading arguments (the trait has an associated type, so
/// there is no list of trait objects).
#[macro_export]
macro_rules! for_each_scheme {
    ($f:ident $(, $arg:expr)*) => {
        $f($($arg,)* &$crate::ed25519::Ed25519);
        $f($($arg,)* &$crate::falcon::Falcon::<9>);
        $f($($arg,)* &$crate::falcon::Falcon::<10>);
        $f($($arg,)* &$crate::mldsa::MlDsa::<::ml_dsa::MlDsa44>::new(
            "ml-dsa-44",
            "NIST-2",
        ));
        $f($($arg,)* &$crate::mldsa::MlDsa::<::ml_dsa::MlDsa65>::new(
            "ml-dsa-65",
            "NIST-3",
        ));
        $f($($arg,)* &$crate::mldsa::MlDsa::<::ml_dsa::MlDsa87>::new(
            "ml-dsa-87",
            "NIST-5",
        ));
        $f($($arg,)* &$crate::slhdsa::SlhDsa::<::slh_dsa::Shake128s>::new(
            "slh-dsa-128s",
        ));
        $f($($arg,)* &$crate::slhdsa::SlhDsa::<::slh_dsa::Shake128f>::new(
            "slh-dsa-128f",
        ));
        $f($($arg,)* &$crate::bls::Bls);
    };
}

/// Fixed seed of the bench keys.
pub const SEED: [u8; 32] = *b"pqcost bench seed, not a key!!!!";

/// Message signed by the bench: `len` bytes of a fixed pattern. The length
/// is the simple-transfer message of `params/solana.toml`.
pub fn message(len: usize) -> Vec<u8> {
    (0..len).map(|i| (i % 251) as u8).collect()
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::expect_used)]
    use super::*;
    use pqcost_core::ParamSet;

    fn round_trip<S: Scheme>(s: &S) {
        let msg = message(150);
        let (mut sk, pk) = s.keygen(&SEED);
        let sig = s.sign(&mut sk, &msg);
        assert!(
            s.verify(&pk, &msg, &sig),
            "{}: valid signature refused",
            s.id()
        );
        let mut bad = sig.clone();
        bad[sig.len() / 2] ^= 1;
        assert!(
            !s.verify(&pk, &msg, &bad),
            "{}: altered signature accepted",
            s.id()
        );
        let mut other = msg.clone();
        other[0] ^= 1;
        assert!(
            !s.verify(&pk, &other, &sig),
            "{}: other message accepted",
            s.id()
        );
        assert!(
            !s.verify(&pk[..pk.len() - 1], &msg, &sig),
            "{}: truncated key accepted",
            s.id()
        );
        assert!(
            !s.verify(&pk, &msg, &sig[..sig.len() - 1]),
            "{}: truncated signature accepted",
            s.id()
        );
        // Same seed, same public key.
        assert_eq!(
            s.keygen(&SEED).1,
            pk,
            "{}: keygen not deterministic",
            s.id()
        );
    }

    #[test]
    fn every_scheme_signs_and_rejects_forgeries() {
        for_each_scheme!(round_trip);
    }

    /// FR-22: the sizes produced by each library equal `params/schemes.toml`.
    /// A gap would be reported, never corrected (CLAUDE.md §2.7).
    fn sizes_match_params<S: Scheme>(s: &S) {
        let params = ParamSet::embedded().unwrap();
        let msg = message(150);
        let (mut sk, pk) = s.keygen(&SEED);
        let sig = s.sign(&mut sk, &msg);
        match s.id() {
            "bls12-381" => {
                assert_eq!(
                    sig.len() as u64,
                    params.consensus.bls_sig_compressed_bytes.value
                );
            }
            "slh-dsa-128f" => {
                // Not in the model; FIPS 205 Table 2: n = 16, signature 17088 B.
                assert_eq!(sig.len(), 17_088);
                assert_eq!(pk.len(), 32);
            }
            id => {
                let p = params.scheme(id).unwrap();
                assert_eq!(sig.len() as u64, p.sig_bytes.value, "{id}: signature");
                assert_eq!(pk.len() as u64, p.pk_bytes.value, "{id}: public key");
            }
        }
    }

    #[test]
    fn sizes_equal_the_specified_ones() {
        for_each_scheme!(sizes_match_params);
    }
}
