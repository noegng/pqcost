import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { makeCore } from "./core";
import { citing, elsewhere, furthest, inputs, LEVELS, matrix, recent, SURFACES, timeline, timelineChains } from "./home-model";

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

test("furthest level per surface: accounts in production, propagation only in the prototype", () => {
  const m = matrix(state.measures, "solana");
  expect(furthest(m.accounts)).toBe("production");
  expect(furthest(m.propagation)).toBe("implemented");
  for (const s of SURFACES) expect(furthest(m[s])).not.toBeUndefined();
});

test("a gap is never counted as a level reached", () => {
  const gap = { ...state.measures[0]!, id: "gap", surface: "programs" as const, level: "research" as const, gap: true };
  expect(furthest(matrix([gap], "solana").programs)).toBeNull();
});

test("other chains come most advanced first", () => {
  const e = elsewhere(state);
  expect(e.every((x) => x.chain !== "solana")).toBe(true);
  const ranks = e.map((x) => LEVELS.indexOf(x.level));
  expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  expect(e[0]?.level).toBe("production");
});

test("timeline: steps taken and announced deadlines are kept apart", () => {
  const t = timeline(state);
  expect(t.done.length + t.targets.length).toBe(state.events.length);
  expect(t.targets.every((e) => e.kind === "target")).toBe(true);
  // Solana's phase 1 is a deadline, not a fact.
  expect(t.targets.some((e) => e.chain === "solana" && e.date === "2027-03-31")).toBe(true);
  expect(t.done.some((e) => e.date === "2027-03-31")).toBe(false);
});

test("recent: steps of the last 30 days before the survey, newest first, no deadline", () => {
  const r = recent(state, 30);
  expect(r.length).toBeGreaterThan(0);
  expect(r.every((e) => e.kind === "done" && e.date <= state.meta.retrieved)).toBe(true);
  const dates = r.map((e) => e.date);
  expect(dates).toEqual([...dates].sort().reverse());
  const old = { ...state, events: [{ ...state.events[0]!, date: "2020-01-01", kind: "done" as const }] };
  expect(recent(old, 30)).toEqual([]);
});

test("every chain of the timeline is listed once for the filter", () => {
  const chains = timelineChains(state);
  expect(new Set(chains).size).toBe(chains.length);
  expect(chains).toContain("solana");
});

test("showcases list their illustrative inputs and the measures citing them", () => {
  const mig = state.showcases["account-migration"];
  expect(mig).toBeDefined();
  if (mig === undefined) return;
  expect(inputs(mig).map((s) => s.replace(/\s/g, " "))).toEqual(["1 000 000 comptes", "3 000 TPS", "100 ‰ du débit réservés"]);
  expect(citing(state, "account-migration").map((m) => m.id)).toContain("solana-account-migration-prototype");
});
