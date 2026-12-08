//! Lemur: synchronized lattice multi-signatures (ePrint 2026/1161). Signers
//! sign the same time slot; the aggregate is a lattice signature whose
//! verification needs every public key.

use std::path::PathBuf;

use lemur_rs::codec::{
    agg_sig_decode, agg_sig_encode, pk_decode_with_profile, pk_encode_with_profile, sig_decode,
    sig_encode,
};
use lemur_rs::lemur::{
    LemurPk, LemurPp, LemurSig, lemur_aggregate, lemur_avrfy, lemur_ivrfy, lemur_keygen,
    lemur_setup_with_profile_and_tau, lemur_sign_seed,
};
use lemur_rs::profile::D256_K4;

use crate::{Aggregator, Error, Library, MESSAGE, Result, Signers, fail};

const ID: &str = "lemur";
/// Slot every signer signs, as in the authors' benchmark.
const SLOT: usize = 0;

pub struct Lemur {
    /// Tree height: 2^tau signing slots per key. 20 is the shipped profile;
    /// tests use a small one, whose keys take seconds instead of minutes.
    pub tau: usize,
    /// Distinct signers generated; the others replicate them.
    pub distinct: usize,
    /// Where generated signers are kept between runs (`None`: not kept).
    pub cache: Option<PathBuf>,
    pp: LemurPp,
}

pub struct LemurSigners {
    pks: Vec<LemurPk>,
    sigs: Vec<LemurSig>,
}

impl Lemur {
    pub fn new(tau: usize, distinct: usize, cache: Option<PathBuf>) -> Self {
        // Public parameters from fixed seeds, as in the authors' benchmark.
        let pp = lemur_setup_with_profile_and_tau(&[0; 32], &[1; 32], &D256_K4, tau);
        Self {
            tau,
            distinct,
            cache,
            pp,
        }
    }

    /// Encoded public key and signature of each distinct signer, from the
    /// cache when every entry there still verifies.
    fn base(&self) -> Result<Vec<(Vec<u8>, Vec<u8>)>> {
        let path = self.cache.as_ref().map(|dir| {
            dir.join(format!(
                "lemur-{}-tau{}-{}.bin",
                &self.library().commit[..7],
                self.tau,
                self.distinct
            ))
        });
        let cached = path.as_ref().and_then(|p| std::fs::read(p).ok());
        if let Some(base) = cached.as_deref().and_then(decode_base)
            && base.len() == self.distinct
            && base.iter().all(|e| self.checks(e))
        {
            return Ok(base);
        }
        let mut base = Vec::with_capacity(self.distinct);
        for i in 0..self.distinct {
            let mut seed = [3u8; 32];
            seed[..8].copy_from_slice(&(i as u64).to_le_bytes());
            let (sk, _state, pk) = lemur_keygen(&self.pp, &seed);
            let sig = lemur_sign_seed(&self.pp, &sk, SLOT, &MESSAGE);
            let entry = (
                pk_encode_with_profile(&pk, self.pp.profile),
                sig_encode(&sig, &self.pp.hvc_pp),
            );
            if !self.checks(&entry) {
                return Err(fail(ID, format!("signer {i} does not verify")));
            }
            base.push(entry);
        }
        if let Some(p) = path {
            let write = p
                .parent()
                .map_or(Ok(()), std::fs::create_dir_all)
                .and_then(|()| std::fs::write(&p, encode_base(&base)));
            write.map_err(|source| Error::Cache {
                path: p.display().to_string(),
                source,
            })?;
        }
        Ok(base)
    }

    /// One encoded signer decodes and verifies on its own.
    fn checks(&self, (pk, sig): &(Vec<u8>, Vec<u8>)) -> bool {
        match (
            pk_decode_with_profile(pk, self.pp.profile),
            sig_decode(sig, &self.pp, SLOT),
        ) {
            (Ok(pk), Ok(sig)) => lemur_ivrfy(&self.pp, &pk, SLOT, &MESSAGE, &sig).is_ok(),
            _ => false,
        }
    }
}

/// Length-prefixed (u32, little-endian) public key, then signature, per signer.
fn encode_base(base: &[(Vec<u8>, Vec<u8>)]) -> Vec<u8> {
    let mut out = Vec::new();
    for (pk, sig) in base {
        for part in [pk, sig] {
            out.extend_from_slice(&u32::try_from(part.len()).unwrap_or(u32::MAX).to_le_bytes());
            out.extend_from_slice(part);
        }
    }
    out
}

fn decode_base(mut bytes: &[u8]) -> Option<Vec<(Vec<u8>, Vec<u8>)>> {
    let mut base = Vec::new();
    while !bytes.is_empty() {
        let (pk, rest) = take_part(bytes)?;
        let (sig, rest) = take_part(rest)?;
        base.push((pk, sig));
        bytes = rest;
    }
    Some(base)
}

/// One length-prefixed part, and the bytes after it.
fn take_part(bytes: &[u8]) -> Option<(Vec<u8>, &[u8])> {
    let (len, rest) = bytes.split_first_chunk::<4>()?;
    let (part, rest) = rest.split_at_checked(usize::try_from(u32::from_le_bytes(*len)).ok()?)?;
    Some((part.to_vec(), rest))
}

impl Aggregator for Lemur {
    type Signers = LemurSigners;

    fn id(&self) -> &'static str {
        ID
    }
    fn family(&self) -> &'static str {
        "sync_lattice_multisig"
    }
    fn scheme(&self) -> &'static str {
        "Lemur"
    }
    fn library(&self) -> Library {
        Library {
            name: "lemur-rs",
            repo: "https://github.com/lemur-sig/lemur",
            commit: "0a32529de1b14dfc20af1065c38c075921e9044e",
        }
    }
    fn settings(&self) -> serde_json::Value {
        serde_json::json!({
            "profile": D256_K4.name,
            "profile_signers": D256_K4.n_signers,
            "tau": self.tau,
            "slot": SLOT,
        })
    }
    fn notes(&self, n: usize) -> Vec<String> {
        let mut notes = vec![format!(
            "{} distinct signers, replicated up to n, as the authors' benchmark does: a key takes minutes to generate (2^{} slots).",
            self.distinct.min(n),
            self.tau
        )];
        if n > 8192 {
            notes.push("Out of profile: the only implemented parameter set is sized for 1024 signers, and its authors call runs above 8192 out of spec.".into());
        }
        notes
    }

    fn signers(&self, n: usize) -> Result<Signers<LemurSigners>> {
        let base = self.base()?;
        let mut pks = Vec::with_capacity(n);
        let mut sigs = Vec::with_capacity(n);
        for (pk, sig) in base.iter().cycle().take(n) {
            pks.push(pk_decode_with_profile(pk, self.pp.profile).map_err(|e| fail(ID, e))?);
            // `LemurSig` is not `Clone`: a copy goes through its encoding.
            sigs.push(sig_decode(sig, &self.pp, SLOT).map_err(|e| fail(ID, e))?);
        }
        Ok(Signers {
            distinct: base.len().min(n),
            signers: LemurSigners { pks, sigs },
        })
    }

    fn aggregate(&self, s: &LemurSigners) -> Result<Vec<u8>> {
        let agg =
            lemur_aggregate(&self.pp, &s.pks, SLOT, &MESSAGE, &s.sigs).map_err(|e| fail(ID, e))?;
        Ok(agg_sig_encode(&agg, s.pks.len(), &self.pp))
    }

    fn verify(&self, s: &LemurSigners, aggregate: &[u8]) -> bool {
        agg_sig_decode(aggregate, &self.pp, SLOT, s.pks.len())
            .is_ok_and(|agg| lemur_avrfy(&self.pp, &s.pks, SLOT, &MESSAGE, &agg).is_ok())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_aggregate_round_trips() {
        crate::tests::round_trip(&Lemur::new(3, 2, None), 4);
    }

    #[test]
    fn signer_cache_round_trips() {
        let base = vec![(vec![1, 2, 3], vec![4]), (vec![], vec![5, 6])];
        assert_eq!(decode_base(&encode_base(&base)), Some(base));
        assert_eq!(decode_base(&[9, 0, 0, 0, 1]), None);
    }
}
