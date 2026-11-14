import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { EXPECTED_API_VERSION, makeCore } from "./core";
import {
  buildRequest,
  fromRequest,
  logGrid,
  loadSweep,
  qcOptions,
  qcSweep,
  saturationByScheme,
  type Catalog,
} from "./explorer-model";
import { parseJson, pointer } from "./json";
import type { Json } from "./types";

wasm.initSync({ module: readFileSync(new URL("./wasm/pqcost_wasm_bg.wasm", import.meta.url)) });
const core = makeCore(wasm);
const cat = core.catalog() as unknown as Catalog;

const dir = new URL("../../crates/pqcost-core/tests/scenarios/", import.meta.url);
const scenarios = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => parseJson(readFileSync(new URL(f, dir), "utf8")) as { request: Json; expect: Record<string, Json> });

test("presets round-trip: controls rebuilt from each reference scenario give its values", () => {
  for (const s of scenarios) {
    const req = buildRequest(fromRequest(s.request), cat, EXPECTED_API_VERSION);
    const r = core.evaluate(req);
    for (const [p, want] of Object.entries(s.expect)) expect(pointer(r, p), p).toEqual(want);
  }
});

test("hybrid order is kept (scenario 05: Ed25519 first)", () => {
  const c = fromRequest(scenarios[4]!.request);
  expect(c.secondary?.scheme).toBe("ed25519");
  expect(c.primary).toEqual({ scheme: "falcon-512", pk: "registered" });
  expect(c.cores).toBe(24);
});

test("qc options cover every family and aggregation of the catalog", () => {
  const keys = qcOptions(cat).map((o) => o.key);
  expect(keys).toContain("bls:compressed");
  expect(keys).toContain("individual:falcon-512");
  expect(keys).toContain("certificateless:falcon-512");
  for (const id of Object.keys(cat.consensus.aggregations)) expect(keys).toContain(`agg:${id}`);
});

test("log grid", () => {
  expect(logGrid(10, 1000)).toEqual([10, 18, 32, 56, 100, 178, 316, 562, 1000]);
});

test("sweeps call the core: points match a direct evaluation", () => {
  const base = scenarios[1]!.request;
  const falcon = qcOptions(cat).filter((o) => o.key === "individual:falcon-512");
  const pts = qcSweep(core, base, falcon, [1000]);
  expect(pts[0]?.bytes).toBe(444347);
  const sat = saturationByScheme(core, base, [cat.schemes["falcon-512"]!], "carried");
  expect(sat.find((r) => r.constraint === "disk")).toMatchObject({ maxTps: 3376, limiting: true });
  const load = loadSweep(core, base, [cat.schemes["falcon-512"]!], "carried", [3000]);
  expect(load[0]?.bandwidthBytesPerS).toBe(10284000);
});

test("unknown CPU cost stays unknown, never zero", () => {
  const base = scenarios[1]!.request;
  const sat = saturationByScheme(core, base, [cat.schemes["ml-dsa-65"]!], "carried");
  const cpu = sat.find((r) => r.constraint === "cpu");
  expect(cpu?.status).toBe("unknown");
  expect(cpu?.maxTps).toBeNull();
});

test("every chart point keeps the core's trace (badge of the charts, CLAUDE.md §2.4)", () => {
  const base = scenarios[1]!.request;
  const opts = qcOptions(cat).filter((o) => o.key.startsWith("agg:") || o.key === "bls:compressed");
  for (const p of qcSweep(core, base, opts, [100, 10000])) {
    expect(p.trace.params.length, p.series).toBeGreaterThan(0);
  }
  // The aggregation tables carry to_verify parameters (e.g. leanVM): it must show.
  expect(qcSweep(core, base, opts, [1000]).some((p) => p.trace.to_verify)).toBe(true);
  for (const r of saturationByScheme(core, base, Object.values(cat.schemes), "carried")) {
    expect(r.trace.params.length, r.scheme).toBeGreaterThan(0);
  }
  for (const p of loadSweep(core, base, Object.values(cat.schemes), "carried", [1000])) {
    expect(p.bandwidthTrace.params.length).toBeGreaterThan(0);
    expect(p.ledgerTrace.params.length).toBeGreaterThan(0);
  }
});
