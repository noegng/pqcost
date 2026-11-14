//! Checked integer helpers: byte counts never go through floats.

use crate::error::{Error, Result};

pub(crate) const PERMILLE: u128 = 1000;
pub(crate) const SECONDS_PER_DAY: u128 = 86_400;
pub(crate) const BITS_PER_BYTE: u128 = 8;
pub(crate) const BITS_PER_BYTE_U64: u64 = 8;
pub(crate) const NS_PER_SECOND: u128 = 1_000_000_000;

/// Checked product of all factors.
pub(crate) fn mul(what: &'static str, factors: &[u128]) -> Result<u128> {
    factors
        .iter()
        .try_fold(1u128, |acc, f| acc.checked_mul(*f))
        .ok_or(Error::Overflow(what))
}

pub(crate) fn to_u64(what: &'static str, value: u128) -> Result<u64> {
    u64::try_from(value).map_err(|_| Error::Overflow(what))
}
