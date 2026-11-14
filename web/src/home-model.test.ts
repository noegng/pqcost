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

test("FR-15: the page layout shows every measure exactly once, whatever its chain or surface", () => {
  // Checks the layout functions the page uses, on the real state and on a
  // state with an extra Solana measure outside the four surfaces.
  const extra = { ...state.measures[0]!, id: "solana-extra-standard", surface: "standards" as const };
  for (const measures of [state.measures, [...state.measures, extra]]) {
    const st = { ...state, measures };
    const m = matrix(measures, "solana");
    const shown = [
      ...SURFACES.flatMap((s) => Object.values(m[s]).flat()),
      ...elsewhere(st),
    ].map((x) => x.id);
    expect(shown.sort()).toEqual(measures.map((x) => x.id).sort());
  }
});

test("FR-15: every deployed or implemented measure of the survey (§2.2, §2.3) is on the page", () => {
  // Ids written here on purpose: removing one from the TOML must fail.
  const ids = new Set(state.measures.map((m) => m.id));
  for (const id of ["solana-v1-tx-4096", "solana-winternitz-vault", "solana-falcon-clients", "solana-account-migration-prototype", "nist-fips-204", "nist-fips-205"]) {
    expect(ids.has(id), id).toBe(true);
  }
});

test("furthest level per surface: accounts in production, propagation a gap", () => {
  const m = matrix(state.measures, "solana");
  expect(furthest(m.accounts)).toBe("production");
  // The only propagation entry is a gap: nothing is reached there.
  expect(furthest(m.propagation)).toBeNull();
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
