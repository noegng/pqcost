import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { makeCore } from "./core";
import { chainRows, citing, deadlineEnd, elsewhere, furthest, inputs, LEVELS, matrix, nextTarget, overdue, recent, SURFACES, timeline, timelineChains } from "./home-model";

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

test("deadlines keep their precision and turn overdue only after their period", () => {
  expect(deadlineEnd("2027-03-31")).toBe("2027-03-31");
  expect(deadlineEnd("2027-02")).toBe("2027-02-28");
  expect(deadlineEnd("2028-02")).toBe("2028-02-29");
  expect(deadlineEnd("2029")).toBe("2029-12-31");
  const solana = nextTarget(state, "solana")!;
  expect(solana.date).toBe("2027-03-31");
  expect(solana.actor).toBe("Anza");
  expect(overdue(solana, "2027-03-31")).toBe(false);
  expect(overdue(solana, "2027-04-01")).toBe(true);
  const month = { ...solana, date: "2027-03" };
  expect(overdue(month, "2027-03-31")).toBe(false);
  expect(overdue(month, "2027-04-01")).toBe(true);
  // A step already taken is never overdue.
  expect(overdue({ ...solana, kind: "done" }, "2099-01-01")).toBe(false);
});

test("the synthesis and the pqcost steps come from the core", () => {
  // Across networks, not one chain.
  const byId = new Map(state.measures.map((m) => [m.id, m.chain]));
  expect(new Set(state.synthesis.sentences.flatMap((x) => x.measures.map((m) => byId.get(m)))).size).toBeGreaterThanOrEqual(3);
  expect(state.synthesis.sentences.length).toBeGreaterThanOrEqual(3);
  const ids = new Set(state.measures.map((m) => m.id));
  for (const s of state.synthesis.sentences) for (const m of s.measures) expect(ids.has(m)).toBe(true);
  expect(state.steps.map((s) => s.status)).toContain("available");
  for (const t of timeline(state).targets) expect(t.done_when_en).toBeTruthy();
});

test("the network comparison has one row per chain, by level, each with its level and next step", () => {
  const rows = chainRows(state);
  expect(new Set(rows.map((r) => r.chain)).size).toBe(rows.length);
  expect(rows.some((r) => r.chain === "nist")).toBe(false);
  for (const r of rows) {
    expect(r.reached.length).toBeGreaterThan(0);
    expect(r.reached.every((m) => m.level === r.top && m.chain === r.chain)).toBe(true);
  }
  // From production down to research.
  const levels = rows.map((r) => LEVELS.indexOf(r.top));
  expect(levels).toEqual([...levels].sort((a, b) => a - b));
  expect(rows.find((r) => r.chain === "ethereum")?.next?.date).toBe("2027-12");
});
