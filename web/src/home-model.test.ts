import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { makeCore } from "./core";
import { citing, elsewhere, furthest, inputs, matrix, SURFACES } from "./home-model";

wasm.initSync({ module: readFileSync(new URL("./wasm/pqcost_wasm_bg.wasm", import.meta.url)) });
const state = makeCore(wasm).state();

test("Solana matrix covers every Solana measure exactly once", () => {
  const m = matrix(state.measures, "solana");
  const placed = Object.values(m).flatMap((row) => Object.values(row).flat());
  expect(placed.length).toBe(state.measures.filter((x) => x.chain === "solana").length);
});

test("FR-15 acceptance: every production and implemented measure is on the page", () => {
  const m = matrix(state.measures, "solana");
  const onHome = new Set([
    ...Object.values(m).flatMap((row) => [...row.production, ...row.implemented]).map((x) => x.id),
    ...elsewhere(state).map((x) => x.id),
  ]);
  for (const x of state.measures.filter((x) => x.level === "production" || x.level === "implemented")) {
    expect(onHome.has(x.id), x.id).toBe(true);
  }
});

test("furthest level per surface: accounts in production, propagation only research", () => {
  const m = matrix(state.measures, "solana");
  expect(furthest(m.accounts)).toBe("production");
  expect(furthest(m.propagation)).toBe("research");
  for (const s of SURFACES) expect(furthest(m[s])).not.toBeUndefined();
});

test("other chains come most advanced first", () => {
  const e = elsewhere(state);
  expect(e.every((x) => x.chain !== "solana")).toBe(true);
  expect(e[0]?.level).toBe("production");
  expect(e.at(-1)?.level).toBe("research");
});

test("showcases list their illustrative inputs and the measures citing them", () => {
  const mig = state.showcases["account-migration"];
  expect(mig).toBeDefined();
  if (mig === undefined) return;
  expect(inputs(mig).map((s) => s.replace(/\s/g, " "))).toEqual(["1 000 000 comptes", "3 000 TPS", "100 ‰ du débit réservés"]);
  expect(citing(state, "account-migration").map((m) => m.id)).toContain("solana-account-migration-prototype");
});
