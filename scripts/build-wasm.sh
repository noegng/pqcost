#!/usr/bin/env bash
# Builds pqcost-wasm and generates the JS bindings for the dashboard.
# Output: web/src/wasm/ (generated, not committed).
set -euo pipefail
cd "$(dirname "$0")/.."
# cargo install puts binaries here; it is not always on PATH.
export PATH="$HOME/.cargo/bin:$PATH"

# The CLI must match the wasm-bindgen crate pinned in Cargo.toml exactly.
want=$(sed -n 's/^wasm-bindgen = "=\(.*\)"$/\1/p' Cargo.toml)
have=$(wasm-bindgen --version 2>/dev/null | awk '{print $2}' || true)
if [[ "$have" != "$want" ]]; then
  echo "wasm-bindgen-cli $want required (found: ${have:-none})." >&2
  echo "Install: cargo install wasm-bindgen-cli --version '=$want' --locked" >&2
  exit 1
fi

cargo build --locked -p pqcost-wasm --target wasm32-unknown-unknown --release
wasm-bindgen --target web --out-dir web/src/wasm \
  target/wasm32-unknown-unknown/release/pqcost_wasm.wasm
ls -l web/src/wasm/pqcost_wasm_bg.wasm
