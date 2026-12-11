// Measurements in the dashboard (FR-30, FR-31): the latest run is chosen
// here; the core replaces the times and computes the gaps, through the same
// WASM path as the site.

import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { makeCore } from "./core";
import { latestRun, measuredField, runAggregationValidation, runValidation, valuesMode, withValues } from "./measured-model";
import type { AggRecord, Json, MeasuredRecord } from "./types";

wasm.initSync({ module: readFileSync(new URL("./wasm/pqcost_wasm_bg.wasm", import.meta.url)) });
const core = makeCore(wasm);

const dir = new URL("../../data/measured/", import.meta.url);
const real: MeasuredRecord[] = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as MeasuredRecord);

const rec = (scheme: string, date: string, commit: string): MeasuredRecord => ({
  scheme,
  env: { cpu: "cpu", os: "os", rustc: "rustc", bench_commit: commit, date },
});

test("the latest run is kept whole, older runs are dropped", () => {
  const run = latestRun([rec("a", "2026-01-01", "x"), rec("b", "2026-02-01", "y"), rec("c", "2026-02-01", "y"), rec("d", "2026-02-01", "z")]);
  expect(run.map((r) => r.scheme)).toEqual(["b", "c"]);
  expect(latestRun([])).toEqual([]);
  expect(latestRun(real)).toHaveLength(real.length);
});

test("the mode lives in the address, papers by default", () => {
  expect(valuesMode("")).toBe("paper");
  expect(valuesMode("?valeurs=mesurees")).toBe("measured");
  const u = withValues("measured", "https://x.test/quantum-atlas/#/explorateur");
  expect(u).toBe("https://x.test/quantum-atlas/?valeurs=mesurees#/explorateur");
  expect(withValues("paper", u)).toBe("https://x.test/quantum-atlas/#/explorateur");
  expect(measuredField("paper", real)).toEqual({});
  expect(measuredField("measured", [])).toEqual({});
});

const request = {
  api_version: 1,
  tx: { signers: 1, signature: [{ scheme: "falcon-512" }] },
  tps: 3000,
  retention_days: 2,
  validators: 1000,
  qc: { family: "individual", scheme: "falcon-512" },
  hardware: { profile: "reference" },
};

test("measured mode changes only the verification time, with its label", () => {
  type Out = { cpu: { verify_ns_per_tx: number; trace: { weakest: string } }; tx: unknown };
  const paper = core.evaluate(request as unknown as Json) as unknown as Out;
  const measured = core.evaluate({ ...request, ...measuredField("measured", latestRun(real)) } as unknown as Json) as unknown as Out;
  expect(paper.cpu.verify_ns_per_tx).toBe(10_000);
  expect(measured.cpu.verify_ns_per_tx).toBe(26_010);
  expect(measured.cpu.trace.weakest).toBe("measured");
  expect(measured.tx).toEqual(paper.tx);
});

test("validation lists the gaps without correcting them", () => {
  const v = runValidation(core, latestRun(real));
  expect(v).not.toBeNull();
  const ed = v?.gaps.find((g) => g.scheme === "ed25519" && g.quantity === "verify_ns");
  expect([ed?.model, ed?.measured, ed?.deviation_permille]).toEqual([40_000, 38_963, -26]);
  const falcon = v?.gaps.find((g) => g.scheme === "falcon-512" && g.quantity === "verify_ratio");
  expect([falcon?.model, falcon?.measured]).toEqual([250, 668]);
  expect(v?.gaps.filter((g) => g.unit === "bytes").every((g) => g.deviation_permille === 0)).toBe(true);
  expect(runValidation(core, [])).toBeNull();
});

const aggDir = new URL("../../data/measured/aggregation/", import.meta.url);
const realAgg: AggRecord[] = readdirSync(aggDir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(new URL(f, aggDir), "utf8")) as AggRecord);

test("aggregation runs are shown next to the model where it has a size (RQ3)", () => {
  const v = runAggregationValidation(core, latestRun(realAgg));
  expect(v?.rows).toHaveLength(realAgg.length);
  const constructions = new Set(v?.rows.map((r) => r.construction));
  expect([...constructions].sort()).toEqual(["falcon-labrador", "leanvm-xmss", "lemur"]);
  for (const r of v?.rows ?? []) {
    expect(r.aggregate_bytes.provenance).toBe("measured");
    const compared = (r.construction === "leanvm-xmss" && Number(r.log_inv_rate) === 1) || r.construction === "lemur";
    expect(r.model !== undefined).toBe(compared);
  }
  expect(runAggregationValidation(core, [])).toBeNull();
});
