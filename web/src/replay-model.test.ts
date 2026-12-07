// Replay of real transactions (PRD §9.5): the dashboard picks the latest
// sample and shows what pqcost-core returns, through the same WASM path.

import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as wasm from "./wasm/pqcost_wasm.js";
import { makeCore } from "./core";
import { latestSample, REPLAY_VARIANTS, replayTrace, runReplay } from "./replay-model";
import type { ReplaySample } from "./types";

wasm.initSync({ module: readFileSync(new URL("./wasm/pqcost_wasm_bg.wasm", import.meta.url)) });
const core = makeCore(wasm);

function sample(collected: string, epoch: number): ReplaySample {
  return {
    format: 1,
    meta: {
      rpc: "test",
      epoch,
      first_slot: 0,
      last_slot: 1,
      sampling: "fabricated",
      blocks_requested: 1,
      blocks_read: 1,
      blocks_skipped: 0,
      collected,
      collector_commit: "0",
      rustc: "test",
    },
    // Three simple transfers (215 B with Ed25519) and one 2451-byte v1
    // transaction seen on mainnet.
    entries: [
      { version: "legacy", category: "transfer", signatures: 1, message_bytes: 150, count: 3 },
      { version: "v1", category: "other", signatures: 1, message_bytes: 2387, count: 1 },
    ],
  };
}

test("the latest collection is shown", () => {
  const picked = latestSample([sample("2026-11-01", 1100), sample("2026-12-07", 1106), sample("2026-12-07", 1107)]);
  expect(picked?.meta.epoch).toBe(1107);
  expect(latestSample([])).toBeNull();
});

test("Ed25519 gives back the observed sizes, through the WASM core", () => {
  const r = runReplay(core, sample("2026-12-07", 1107));
  expect(r).not.toBeNull();
  expect(r?.transactions).toBe(4);
  expect(r?.variants).toHaveLength(REPLAY_VARIANTS.length);
  const ed = r?.variants[0];
  expect(ed?.quantiles_bytes[0]).toBe(215);
  expect(ed?.quantiles_bytes[100]).toBe(2451);
  expect(ed?.all.over_legacy).toBe(1);
  expect(ed?.all.over_v1).toBe(0);
});

test("the sample is labelled measured, never stronger", () => {
  const r = runReplay(core, sample("2026-12-07", 1107));
  if (r === null) throw new Error("no replay");
  expect(replayTrace(r).weakest).toBe("measured");
});

test("every bundled sample replays without error", () => {
  const r = runReplay(core);
  if (r !== null) expect(r.transactions).toBeGreaterThan(0);
});
