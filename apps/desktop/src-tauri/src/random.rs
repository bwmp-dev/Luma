use rand::rand_core::UnwrapErr;
use rand::rngs::SysRng;

/// The operating system's random source, for keys, nonces, salts and tokens.
/// Panics if the system cannot supply randomness: continuing without it would
/// mean predictable secrets.
pub(crate) fn os_rng() -> UnwrapErr<SysRng> {
    UnwrapErr(SysRng)
}
