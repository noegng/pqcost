import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { makeCore } from "./core";
import { FIELDS, showField, traceFor } from "./fields";
import { pointer } from "./json";

wasm.initSync({ module: readFileSync(new URL("./wasm/pqcost_wasm_bg.wasm", import.meta.url)) });
const state = makeCore(wasm).state();

test("every highlighted field of the protocol state has a label", () => {
  for (const sc of Object.values(state.showcases)) {
    for (const p of sc.highlight) expect(FIELDS[p], `${sc.id} ${p}`).toBeDefined();
  }
});

test("every highlighted value has a trace for its badge", () => {
  for (const sc of Object.values(state.showcases)) {
    for (const v of sc.variants) {
      for (const p of sc.highlight) {
        const t = traceFor(v.result, p);
        expect(t?.params.length, `${sc.id} ${v.label} ${p}`).toBeGreaterThan(0);
      }
    }
  }
});

test("null is never shown as zero", () => {
  const mig = state.showcases["account-migration"];
  const v = mig?.variants[1];
  expect(v).toBeDefined();
  if (v === undefined) return;
  const shown = showField("/legacy/txs_per_account", pointer(v.result, "/legacy/txs_per_account"));
  expect(shown.tone).toBe("bad");
  expect(shown.text).toMatch(/impossible/);
});

test("fits and margins carry a tone", () => {
  expect(showField("/tx/legacy/fits", false)).toEqual({ text: "ne tient pas", tone: "bad" });
  expect(showField("/tx/v1/margin_bytes", 2382).text.replace(/\s/g, " ")).toBe("+2 382 o");
  expect(showField("/qc/basis", "upper_bound").tone).toBe("warn");
  expect(showField("/cpu_complete", false).tone).toBe("warn");
});

test("migration ledger uses compact units without masking impossible plans", () => {
  expect(showField("/v1/ledger_bytes", 423257000000, "compact").text).toBe("423,26 Go");
  expect(showField("/v1/ledger_bytes", null, "compact").text).toBe("impossible");
});
