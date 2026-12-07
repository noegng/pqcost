// Replay of real Solana transactions (PRD §9.5): which sample to show and
// which signature variants to apply. The shares and sizes come from
// pqcost-core::replay; nothing is computed here.

import type { Core } from "./core";
import { tr } from "./i18n";
import { mergeTraces } from "./provenance";
import type { Json, ReplayResult, ReplaySample, SigComponent, Trace } from "./types";

// Every sample collected by solana-replay, bundled at build time.
const SAMPLES = import.meta.glob<ReplaySample>("../../data/replay/*.json", { eager: true, import: "default" });

/** The most recent sample (latest collection date, then latest epoch). */
export function latestSample(samples: ReplaySample[] = Object.values(SAMPLES)): ReplaySample | null {
  return (
    [...samples].sort((a, b) => b.meta.collected.localeCompare(a.meta.collected) || b.meta.epoch - a.meta.epoch)[0] ??
    null
  );
}

/** Today's signature first, then the candidates, smallest first. */
export const REPLAY_VARIANTS: readonly SigComponent[][] = [
  [{ scheme: "ed25519" }],
  [{ scheme: "falcon-512", pk: "registered" }],
  [{ scheme: "falcon-512", pk: "carried" }],
  [{ scheme: "ml-dsa-44", pk: "registered" }],
  [{ scheme: "ml-dsa-44", pk: "carried" }],
];

export function runReplay(core: Core, sample: ReplaySample | null = latestSample()): ReplayResult | null {
  if (sample === null) return null;
  return core.replay({
    api_version: 1,
    replay: { sample, variants: REPLAY_VARIANTS },
  } as unknown as Json);
}

/** The sample itself is a measurement by our collector; the sizes add the
 * parameters of the model. */
export function replayTrace(r: ReplayResult): Trace {
  return mergeTraces([r.trace, { weakest: "measured", to_verify: false, params: [] }]);
}

const SCHEME_NAME: Readonly<Record<string, string>> = { ed25519: "Ed25519", "falcon-512": "Falcon-512", "ml-dsa-44": "ML-DSA-44" };

/** "Falcon-512, key registered once", for a replay variant. */
export function variantLabel(sig: SigComponent[]): string {
  return sig
    .map((c) => {
      const name = SCHEME_NAME[c.scheme] ?? c.scheme;
      if (c.scheme === "ed25519") return tr(`${name} (aujourd'hui)`, `${name} (today)`);
      return c.pk === "registered" ? tr(`${name}, clé enregistrée`, `${name}, key registered`) : tr(`${name}, clé portée`, `${name}, key carried`);
    })
    .join(" + ");
}

/** Share in percent, from the core's integer per-ten-thousand. */
export const percent = (permyriad: number): number => permyriad / 100;
