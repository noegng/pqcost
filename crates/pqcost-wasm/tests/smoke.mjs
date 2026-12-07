// Smoke test of the generated bindings under Node (no dependency: node:test).
// Run after scripts/build-wasm.sh:  node --test crates/pqcost-wasm/tests/smoke.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const pkg = join(root, "web/src/wasm");
const wasm = await import(join(pkg, "pqcost_wasm.js"));
wasm.initSync({ module: readFileSync(join(pkg, "pqcost_wasm_bg.wasm")) });

const pointer = (obj, p) =>
  p.split("/").slice(1).reduce((o, k) => (o === undefined ? o : o[k]), obj);

function replay(dir, call) {
  const path = join(root, "crates/pqcost-core/tests", dir);
  const files = readdirSync(path).filter((f) => f.endsWith(".json")).sort();
  assert.ok(files.length > 0);
  for (const f of files) {
    const s = JSON.parse(readFileSync(join(path, f), "utf8"));
    const out = JSON.parse(call(JSON.stringify(s.request)));
    assert.equal(out.ok, true, `${f}: ${JSON.stringify(out.error)}`);
    for (const [p, want] of Object.entries(s.expect)) {
      assert.deepEqual(pointer(out.result, p), want, `${f} ${p}`);
    }
  }
}

test("api version", () => assert.equal(wasm.apiVersion(), 1));

test("reference scenarios give the core's values", () =>
  replay("scenarios", wasm.evaluate));

test("migration scenarios give the core's values", () =>
  replay("migration", wasm.migration));

test("state and catalog load", () => {
  const state = JSON.parse(wasm.state());
  assert.equal(state.ok, true);
  assert.equal(
    state.result.showcases["tx-limits"].variants[1].result.tx.total_bytes,
    1714,
  );
  const catalog = JSON.parse(wasm.catalog());
  assert.equal(catalog.result.schemes["falcon-512"].sig_bytes.value, 666);
});

test("errors come back as envelopes, not exceptions", () => {
  const out = JSON.parse(wasm.evaluate("not json"));
  assert.equal(out.ok, false);
  assert.equal(out.error.kind, "request");
});

test("measured run: validation and measured evaluation", () => {
  const dir = join(root, "data/measured");
  const measured = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
  const v = JSON.parse(wasm.validation(JSON.stringify({ api_version: 1, measured })));
  assert.equal(v.ok, true, JSON.stringify(v.error));
  assert.ok(v.result.gaps.length > 0);
  const s = JSON.parse(readFileSync(join(root, "crates/pqcost-core/tests/scenarios", readdirSync(join(root, "crates/pqcost-core/tests/scenarios")).sort()[0]), "utf8"));
  const out = JSON.parse(wasm.evaluate(JSON.stringify({ ...s.request, measured })));
  assert.equal(out.ok, true, JSON.stringify(out.error));
});
