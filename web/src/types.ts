// Shapes of the JSON returned by pqcost-core (types only: no model logic).

/** Byte counts and other integers: `bigint` when beyond 2^53 (see json.ts). */
export type Int = number | bigint;

export type Provenance = "spec" | "paper" | "measured" | "assumption";
export type Status = "verified" | "to_verify";

export interface Param {
  id: string;
  value: Int;
  unit: "bytes" | "ns" | "permille" | "bps" | "count";
  provenance: Provenance;
  status: Status;
  source?: string;
  retrieved: string;
  note?: string;
}

export interface Trace {
  /** `null` when the value depends on no parameter (pure user input). */
  weakest: Provenance | null;
  to_verify: boolean;
  params: Param[];
}

export type Envelope<T> =
  | { api_version: number; ok: true; result: T }
  | { api_version: number; ok: false; error: { kind: string; message: string } };

// ---- protocol state (params/protocol_state.toml) ---------------------------

export type Level = "production" | "implemented" | "proposed" | "research";
export type Surface = "accounts" | "propagation" | "consensus" | "programs" | "standards";
export type ClaimStatus = "read" | "to_verify";

export interface SourceRef {
  label: string;
  label_en?: string;
  url?: string;
}

export interface Measure {
  id: string;
  chain: string;
  surface: Surface;
  level: Level;
  title: string;
  title_en: string;
  summary: string;
  summary_en: string;
  lead?: string;
  lead_en?: string;
  since?: string;
  status: ClaimStatus;
  retrieved: string;
  sources: SourceRef[];
  showcases: string[];
  /** Exposed surface with no measure found: a gap, not a level reached. */
  gap: boolean;
}

export interface TimelineEvent {
  /** `YYYY-MM-DD` or `YYYY-MM`. */
  date: string;
  /** `done`: happened; `target`: a date announced for the future. */
  kind: "done" | "target";
  chain: string;
  title: string;
  title_en: string;
  status: ClaimStatus;
  retrieved: string;
  sources: SourceRef[];
  measures: string[];
}

export type Json = null | boolean | number | bigint | string | Json[] | { [key: string]: Json };

export interface Variant {
  label: string;
  label_en: string;
  request: Json;
  result: Json;
}

export interface Showcase {
  id: string;
  kind: "evaluate" | "migration";
  title: string;
  title_en: string;
  question: string;
  question_en: string;
  highlight: string[];
  variants: Variant[];
}

export interface ProtocolState {
  meta: { retrieved: string; survey: string };
  measures: Measure[];
  /** Sorted by date by the core, oldest first. */
  events: TimelineEvent[];
  showcases: Record<string, Showcase>;
}
