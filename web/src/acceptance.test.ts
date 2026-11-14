// Acceptance test of PRD §9.2 (FR-14): for the 5 frozen reference scenarios,
// the dashboard obtains exactly the values of the core's own test
// (crates/pqcost-core/tests/scenarios), through the same path as the UI:
// core.ts → WASM → bigint-safe JSON → JSON pointer. The 2 migration scenarios
// (FR-07) are checked the same way.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { makeCore } from "./core";
import { formatBytes, formatInt } from "./format";
import { parseJson, pointer } from "./json";
import type { Json } from "./types";

wasm.initSync({ module: readFileSync(new URL("./wasm/pqcost_wasm_bg.wasm", import.meta.url)) });
const core = makeCore(wasm);

interface Scenario {
  file: string;
  name: string;
  request: Json;
  expect: Record<string, Json>;
}

function load(dir: string): Scenario[] {
  const base = new URL(`../../crates/pqcost-core/tests/${dir}/`, import.meta.url);
  return readdirSync(base)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((file) => {
      const s = parseJson(readFileSync(new URL(file, base), "utf8")) as unknown as Omit<Scenario, "file">;
      return { ...s, file };
    });
}

const reference = load("scenarios");
const migration = load("migration");

// Display check: every exact integer the core returns must appear, digit for
// digit, in what the dashboard prints (formatBytes keeps the exact value).
const digits = (s: string) => s.replace(/[\s  ]/g, "");

describe("FR-14: reference scenarios", () => {
  test("there are exactly 5 (PRD §9.2)", () => expect(reference).toHaveLength(5));

  test.each(reference.map((s) => [s.file, s] as const))("%s", (_file, s) => {
    const result = core.evaluate(s.request);
    for (const [path, want] of Object.entries(s.expect)) {
      const got = pointer(result, path);
      expect(got, `${s.name} ${path}`).toEqual(want);
      if (typeof got === "number" || typeof got === "bigint") {
        expect(digits(formatBytes(got))).toContain(digits(formatInt(got)));
        expect(digits(formatInt(got))).toBe(String(got));
      }
    }
  });
});

describe("FR-07: migration scenarios", () => {
  test("there are 2", () => expect(migration).toHaveLength(2));

  test.each(migration.map((s) => [s.file, s] as const))("%s", (_file, s) => {
    const result = core.migration(s.request);
    for (const [path, want] of Object.entries(s.expect)) {
      expect(pointer(result, path), `${s.name} ${path}`).toEqual(want);
    }
  });
});

test("the protocol-state showcases agree with the reference scenarios", () => {
  // Scenario 02 and the Falcon variant of the "tx-limits" showcase describe
  // the same transaction: one number, one model.
  const s02 = reference.find((s) => s.file.startsWith("02-"));
  const falcon = core.state().showcases["tx-limits"]?.variants[1];
  expect(s02).toBeDefined();
  expect(falcon).toBeDefined();
  if (s02 !== undefined && falcon !== undefined) {
    expect(pointer(falcon.result, "/tx/total_bytes")).toEqual(s02.expect["/tx/total_bytes"]);
  }
});
