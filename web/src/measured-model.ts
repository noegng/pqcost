// Measurements of pqbench (PRD §9.4): which run to show, and the paper /
// measured switch (FR-30). The core replaces the verification times and
// computes the gaps (FR-31); nothing is computed here.

import type { Core } from "./core";
import type { AggRecord, AggValidation, Json, MeasuredRecord, Validation } from "./types";

// Every run of pqbench, bundled at build time.
const RECORDS = import.meta.glob<MeasuredRecord>("../../data/measured/*.json", { eager: true, import: "default" });

// Every run of pqagg (aggregation, RQ3), bundled at build time.
const AGG_RECORDS = import.meta.glob<AggRecord>("../../data/measured/aggregation/*.json", { eager: true, import: "default" });

/** Records of the most recent run (latest date, then one bench commit): the
 * core refuses records of different runs. By default, pqbench's. */
export function latestRun(): MeasuredRecord[];
export function latestRun<R extends { env: MeasuredRecord["env"] }>(records: R[]): R[];
export function latestRun(records: Array<{ env: MeasuredRecord["env"] }> = Object.values(RECORDS)): Array<{ env: MeasuredRecord["env"] }> {
  const latest = [...records].sort((a, b) => b.env.date.localeCompare(a.env.date))[0];
  if (latest === undefined) return [];
  return records.filter((r) => r.env.date === latest.env.date && r.env.bench_commit === latest.env.bench_commit);
}

export type Values = "paper" | "measured";

const PARAM = "valeurs";

/** Values shown, from the address: `?valeurs=mesurees`; papers by default. */
export function valuesMode(search: string = location.search): Values {
  return new URLSearchParams(search).get(PARAM) === "mesurees" ? "measured" : "paper";
}

/** Address with the given mode, keeping the rest (the page is in the hash). */
export function withValues(v: Values, url: string = location.href): string {
  const u = new URL(url);
  if (v === "measured") u.searchParams.set(PARAM, "mesurees");
  else u.searchParams.delete(PARAM);
  return u.toString();
}

/** The `measured` field of a request: the run in measured mode, else none. */
export function measuredField(v: Values, run: MeasuredRecord[] = latestRun()): { measured?: Json } {
  return v === "measured" && run.length > 0 ? { measured: run as unknown as Json } : {};
}

export function runValidation(core: Core, run: MeasuredRecord[] = latestRun()): Validation | null {
  if (run.length === 0) return null;
  return core.validation({ api_version: 1, measured: run } as unknown as Json);
}

export function runAggregationValidation(core: Core, run: AggRecord[] = latestRun(Object.values(AGG_RECORDS))): AggValidation | null {
  if (run.length === 0) return null;
  return core.aggregationValidation({ api_version: 1, measured: run } as unknown as Json);
}

/** Link to a file of the repository (sources of measured values). */
export const repoFile = (path: string): string => `https://github.com/noegng/quantum-atlas/blob/main/${path}`;
