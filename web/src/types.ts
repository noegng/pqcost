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
  /** `YYYY-MM-DD`, `YYYY-MM` or `YYYY`: the precision of the source. */
  date: string;
  /** `done`: happened; `target`: a date announced for the future. */
  kind: "done" | "target";
  chain: string;
  title: string;
  title_en: string;
  /** Who carries a deadline, and what must be observed for it to be met
   * (always given for a `target`). */
  actor?: string;
  done_when?: string;
  done_when_en?: string;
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

export interface Sentence {
  text: string;
  text_en: string;
  measures: string[];
}

/** The dated summary that opens the home page. */
export interface Synthesis {
  chain: string;
  question: string;
  question_en: string;
  sentences: Sentence[];
}

/** A next experiment of pqcost itself. */
export interface Step {
  id: string;
  question: string;
  question_en: string;
  status: "available" | "planned" | "open";
  date?: string;
  refs: SourceRef[];
  /** The day the author last confirmed the status. */
  reviewed?: string;
}

export interface ProtocolState {
  meta: { retrieved: string; survey: string };
  synthesis: Synthesis;
  measures: Measure[];
  /** Sorted by date by the core, oldest first. */
  events: TimelineEvent[];
  steps: Step[];
  showcases: Record<string, Showcase>;
}

// ---- replay of real Solana transactions (pqcost-core::replay) -------------

export type TxVersion = "legacy" | "v0" | "v1";
export type TxCategory = "vote" | "transfer" | "other";

export interface SampleMeta {
  rpc: string;
  epoch: number;
  first_slot: number;
  last_slot: number;
  sampling: string;
  blocks_requested: number;
  blocks_read: number;
  blocks_skipped: number;
  collected: string;
  collector_commit: string;
  rustc: string;
}

/** Content of a data/replay/*.json file, written by solana-replay. */
export interface ReplaySample {
  format: number;
  meta: SampleMeta;
  entries: Array<{ version: TxVersion; category: TxCategory; signatures: number; message_bytes: number; count: number }>;
}

export interface SigComponent {
  scheme: string;
  pk?: "carried" | "registered";
}

export interface Overflow {
  transactions: number;
  over_legacy: number;
  over_v1: number;
  over_legacy_permyriad: number;
  over_v1_permyriad: number;
}

export interface ReplayVariant {
  signature: SigComponent[];
  all: Overflow;
  without_votes: Overflow;
  /** 101 sizes: index p is the p-th percentile. */
  quantiles_bytes: number[];
}

export interface Share<T> {
  value: T;
  transactions: number;
  /** Share of the sample in 1/10000, from the core. */
  permyriad: number;
}

export interface ReplayResult {
  meta: SampleMeta;
  transactions: number;
  by_category: Array<Share<TxCategory>>;
  by_version: Array<Share<TxVersion>>;
  by_signatures: Array<Share<number>>;
  variants: ReplayVariant[];
  trace: Trace;
}

// ---- measurements (data/measured, pqbench) ---------------------------------

/** One `data/measured/*.json`; the core reads the fields it needs. */
export interface MeasuredRecord {
  scheme: string;
  parameter_set?: string;
  env: { cpu: string; os: string; arch?: string; rustc: string; bench_commit: string; bench_profile?: string; date: string };
  [field: string]: unknown;
}

export type Quantity = "sig_bytes" | "pk_bytes" | "verify_ns" | "verify_ratio";

export interface Gap {
  scheme: string;
  quantity: Quantity;
  unit: Param["unit"];
  /** `null`: the model has no figure for it. */
  model: Int | null;
  trace: Trace;
  measured: Int;
  /** The measured value with its label, source and status (from the core). */
  measured_param: Param;
  measured_ci95?: [Int, Int];
  ratio_permille?: Int;
  deviation_permille?: Int;
}

export interface Validation {
  env: MeasuredRecord["env"];
  runs: Array<{ scheme: string; parameter_set?: string; library: string; source: string }>;
  gaps: Gap[];
}

/** One run of pqagg (`data/measured/aggregation/`), as the core reads it. */
export interface AggRecord {
  construction: string;
  n: number;
  env: MeasuredRecord["env"];
  [field: string]: unknown;
}

/** Basis of a size taken from published points (pqcost-core `SizeBasis`). */
export type SizeBasis = "formula" | "published_point" | "interpolated" | "upper_bound" | "beyond_published_range";

export interface AggRow {
  construction: string;
  family: string;
  scheme: string;
  library: string;
  repo: string;
  source: string;
  n: Int;
  distinct_signers: Int;
  log_inv_rate?: Int;
  low_memory: boolean;
  aggregate_bytes: Param;
  aggregate_ns: Param;
  verify_ns: Param;
  peak_memory_bytes: Param;
  model?: { bytes: Int; basis: SizeBasis; trace: Trace; ratio_permille?: Int; deviation_permille?: Int };
  notes: string[];
}

export interface AggValidation {
  env: MeasuredRecord["env"];
  rows: AggRow[];
}
