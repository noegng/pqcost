//! Decoding of serialized Solana transactions, only as far as the replay
//! needs: signature count, message size and a coarse category.
//!
//! Layouts (checked on 2026-12-07):
//! - legacy and v0: `compact-u16 n`, `n × 64` signatures, then the message
//!   (v0 messages start with the byte `0x80`), per
//!   solana.com transaction-structure.mdx@5b60365;
//! - v1: `0x81`, header, config mask, lifetime, instructions, addresses,
//!   config values, instruction headers and payloads, then the signatures
//!   last and unprefixed, per SIMD-0385@6cc1753 (l. 54-71).

use pqcost_core::replay::{Category, TxVersion};

/// System program and Vote program addresses (all-zero key, and
/// `Vote111111111111111111111111111111111111111` in base58).
const SYSTEM_PROGRAM: [u8; 32] = [0; 32];
const VOTE_PROGRAM: [u8; 32] = [
    7, 97, 72, 29, 53, 116, 116, 187, 124, 77, 118, 36, 235, 211, 189, 179, 216, 53, 94, 115, 209,
    16, 67, 252, 13, 163, 83, 128, 0, 0, 0, 0,
];
/// System `Transfer`: u32 discriminant 2 then a u64 amount.
const TRANSFER_TAG: [u8; 4] = [2, 0, 0, 0];
const TRANSFER_DATA_BYTES: usize = 12;
const SIGNATURE_BYTES: usize = 64;
const V1_VERSION_BYTE: u8 = 129;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Decoded {
    pub version: TxVersion,
    pub category: Category,
    pub signatures: u64,
    pub message_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodeError(pub String);

impl std::fmt::Display for DecodeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for DecodeError {}

fn err<T>(what: &str) -> Result<T, DecodeError> {
    Err(DecodeError(what.to_owned()))
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, at: 0 }
    }

    fn take(&mut self, n: usize) -> Result<&'a [u8], DecodeError> {
        let end = self
            .at
            .checked_add(n)
            .filter(|&e| e <= self.bytes.len())
            .ok_or_else(|| DecodeError(format!("truncated at byte {}", self.at)))?;
        let out = &self.bytes[self.at..end];
        self.at = end;
        Ok(out)
    }

    fn u8(&mut self) -> Result<u8, DecodeError> {
        Ok(self.take(1)?[0])
    }

    fn u16_le(&mut self) -> Result<u16, DecodeError> {
        let b = self.take(2)?;
        Ok(u16::from_le_bytes([b[0], b[1]]))
    }

    fn u32_le(&mut self) -> Result<u32, DecodeError> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }

    /// compact-u16 (shortvec): 7 bits per byte, high bit = continuation.
    fn compact_u16(&mut self) -> Result<usize, DecodeError> {
        let mut value: usize = 0;
        for i in 0..3 {
            let b = self.u8()?;
            value |= usize::from(b & 0x7f) << (7 * i);
            if b & 0x80 == 0 {
                return Ok(value);
            }
        }
        err("compact-u16 longer than 3 bytes")
    }

    fn key(&mut self) -> Result<[u8; 32], DecodeError> {
        let mut k = [0; 32];
        k.copy_from_slice(self.take(32)?);
        Ok(k)
    }
}

struct Instruction<'a> {
    program: usize,
    data: &'a [u8],
}

fn categorize(
    keys: &[[u8; 32]],
    instructions: &[Instruction<'_>],
) -> Result<Category, DecodeError> {
    let mut programs = Vec::with_capacity(instructions.len());
    for ix in instructions {
        match keys.get(ix.program) {
            Some(k) => programs.push(*k),
            // A program loaded from a lookup table: neither vote nor transfer.
            None => return Ok(Category::Other),
        }
    }
    if !programs.is_empty() && programs.iter().all(|p| *p == VOTE_PROGRAM) {
        return Ok(Category::Vote);
    }
    if let [ix] = instructions
        && programs[0] == SYSTEM_PROGRAM
        && ix.data.len() == TRANSFER_DATA_BYTES
        && ix.data.starts_with(&TRANSFER_TAG)
    {
        return Ok(Category::Transfer);
    }
    Ok(Category::Other)
}

/// Legacy or v0 message, after the signature section.
fn legacy_message(r: &mut Reader<'_>, v0: bool) -> Result<Category, DecodeError> {
    if v0 {
        r.u8()?;
    }
    r.take(3)?;
    let n_keys = r.compact_u16()?;
    let keys = (0..n_keys)
        .map(|_| r.key())
        .collect::<Result<Vec<_>, _>>()?;
    r.take(32)?;
    let n_ix = r.compact_u16()?;
    let mut ixs = Vec::with_capacity(n_ix);
    for _ in 0..n_ix {
        let program = usize::from(r.u8()?);
        let n_acc = r.compact_u16()?;
        r.take(n_acc)?;
        let len = r.compact_u16()?;
        ixs.push(Instruction {
            program,
            data: r.take(len)?,
        });
    }
    categorize(&keys, &ixs)
}

fn v1(bytes: &[u8]) -> Result<Decoded, DecodeError> {
    let mut r = Reader::new(bytes);
    r.u8()?;
    let required_signatures = usize::from(r.u8()?);
    r.take(2)?;
    let mask = r.u32_le()?;
    r.take(32)?;
    let n_ix = usize::from(r.u8()?);
    let n_addr = usize::from(r.u8()?);
    let keys = (0..n_addr)
        .map(|_| r.key())
        .collect::<Result<Vec<_>, _>>()?;
    r.take(4 * mask.count_ones() as usize)?;
    let mut headers = Vec::with_capacity(n_ix);
    for _ in 0..n_ix {
        let program = usize::from(r.u8()?);
        let n_acc = usize::from(r.u8()?);
        let len = usize::from(r.u16_le()?);
        headers.push((program, n_acc, len));
    }
    let mut ixs = Vec::with_capacity(n_ix);
    for (program, n_acc, len) in headers {
        r.take(n_acc)?;
        ixs.push(Instruction {
            program,
            data: r.take(len)?,
        });
    }
    let sig_bytes = required_signatures * SIGNATURE_BYTES;
    if bytes.len() - r.at != sig_bytes {
        return Err(DecodeError(format!(
            "v1: {} bytes after the payloads, {sig_bytes} expected for {required_signatures} signature(s)",
            bytes.len() - r.at
        )));
    }
    Ok(Decoded {
        version: TxVersion::V1,
        category: categorize(&keys, &ixs)?,
        signatures: required_signatures as u64,
        message_bytes: r.at as u64,
    })
}

/// Decodes one serialized transaction. `rpc_version` is the `version` field
/// of `getBlock` (`"legacy"`, `0` or `1`), cross-checked with the bytes.
pub fn decode(bytes: &[u8], rpc_version: &serde_json::Value) -> Result<Decoded, DecodeError> {
    let version = match rpc_version {
        serde_json::Value::String(s) if s == "legacy" => TxVersion::Legacy,
        serde_json::Value::Number(n) if n.as_u64() == Some(0) => TxVersion::V0,
        serde_json::Value::Number(n) if n.as_u64() == Some(1) => TxVersion::V1,
        other => return Err(DecodeError(format!("unknown transaction version {other}"))),
    };
    if version == TxVersion::V1 {
        if bytes.first() != Some(&V1_VERSION_BYTE) {
            return err("v1 transaction without its version byte");
        }
        return v1(bytes);
    }
    let mut r = Reader::new(bytes);
    let n = r.compact_u16()?;
    if n == 0 {
        return err("transaction without signature");
    }
    r.take(n * SIGNATURE_BYTES)?;
    let message_start = r.at;
    let is_v0 = r.bytes.get(message_start).is_some_and(|b| b & 0x80 != 0);
    if is_v0 != (version == TxVersion::V0) {
        return Err(DecodeError(format!(
            "RPC says {version:?}, message prefix says otherwise"
        )));
    }
    let category = legacy_message(&mut r, is_v0)?;
    Ok(Decoded {
        version,
        category,
        signatures: n as u64,
        message_bytes: (bytes.len() - message_start) as u64,
    })
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::expect_used)]
    use super::*;
    use base64::Engine;
    use serde_json::json;

    /// Real mainnet transactions (public data), slot 478 544 000 (epoch
    /// 1107), with the values read independently through `encoding: json`.
    fn vector(name: &str) -> (Vec<u8>, serde_json::Value) {
        let path = format!("{}/tests/vectors/{name}.json", env!("CARGO_MANIFEST_DIR"));
        let v: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(v["base64"].as_str().unwrap())
            .unwrap();
        (bytes, v)
    }

    #[test]
    fn real_vectors_decode_as_read_from_the_rpc() {
        for name in ["legacy", "v0", "v1"] {
            let (bytes, v) = vector(name);
            let d = decode(&bytes, &v["version"]).unwrap();
            assert_eq!(d.signatures, v["signatures"].as_u64().unwrap(), "{name}");
            let prefix = if d.version == TxVersion::V1 { 0 } else { 1 };
            assert_eq!(
                d.message_bytes + prefix + 64 * d.signatures,
                bytes.len() as u64,
                "{name}"
            );
            assert_eq!(
                serde_json::to_value(d.category).unwrap(),
                v["category"],
                "{name}"
            );
        }
    }

    #[test]
    fn a_simple_transfer_is_recognized() {
        // Built from the documented layout: 1 signature, 3 keys (payer,
        // recipient, System program), 1 System transfer: 215 bytes.
        let mut tx = vec![1];
        tx.extend([0xaa; 64]);
        tx.extend([1, 0, 1, 3]);
        tx.extend([0x11; 32]);
        tx.extend([0x22; 32]);
        tx.extend(SYSTEM_PROGRAM);
        tx.extend([0x33; 32]);
        tx.extend([1, 2, 2, 0, 1, 12]);
        tx.extend(TRANSFER_TAG);
        tx.extend(1_000u64.to_le_bytes());
        assert_eq!(tx.len(), 215);
        let d = decode(&tx, &json!("legacy")).unwrap();
        assert_eq!(d.category, Category::Transfer);
        assert_eq!((d.signatures, d.message_bytes), (1, 150));
    }

    #[test]
    fn broken_inputs_are_errors() {
        assert!(decode(&[], &json!("legacy")).is_err());
        assert!(decode(&[1, 0, 0], &json!("legacy")).is_err());
        assert!(decode(&[0x81, 1], &json!(1)).is_err());
        assert!(decode(&[1; 300], &json!(2)).is_err());
        // The RPC version must match the bytes.
        let (bytes, _) = vector("v0");
        assert!(decode(&bytes, &json!("legacy")).is_err());
    }
}
