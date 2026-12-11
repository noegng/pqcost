import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { CoreError, makeCore } from "./core";
import { pointer } from "./json";

wasm.initSync({ module: readFileSync(new URL("./wasm/pqcost_wasm_bg.wasm", import.meta.url)) });
const core = makeCore(wasm);

test("state comes with evaluated showcases", () => {
  const s = core.state();
  expect(s.measures.some((m) => m.id === "solana-v1-tx-4096" && m.level === "production")).toBe(true);
  const falcon = s.showcases["tx-limits"]?.variants[1];
  expect(falcon && pointer(falcon.result, "/tx/total_bytes")).toBe(1714);
});

test("a showcase request replays to the same result", () => {
  const v = core.state().showcases["account-migration"]?.variants[0];
  expect(v).toBeDefined();
  if (v !== undefined) expect(core.migration(v.request)).toEqual(v.result);
});

test("core errors become typed exceptions", () => {
  expect(() => core.evaluate({ api_version: 1 })).toThrow(CoreError);
});

test("bigint inputs reach the core exactly", () => {
  // u64::MAX TPS overflows inside the model: the error proves the value
  // arrived as an integer and not as a rounded float or a string.
  const req = core.state().showcases["tx-limits"]?.variants[0]?.request as Record<string, unknown>;
  try {
    core.evaluate({ ...(req as object), tps: 18446744073709551615n } as never);
    expect.unreachable();
  } catch (e) {
    expect(e).toBeInstanceOf(CoreError);
    expect((e as CoreError).kind).toBe("overflow");
  }
});

test("an API version mismatch is refused", () => {
  expect(() => makeCore({ ...wasm, apiVersion: () => 2 })).toThrow(/Version attendue : 1/);
});
