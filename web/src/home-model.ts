// Pure data shaping for the home page (FR-15 to FR-17). No model numbers are
// computed here: the figures come from the evaluated showcases.

import { formatInt } from "./format";
import { dict } from "./i18n";
import { pointer } from "./json";
import type { Json, Level, Measure, ProtocolState, Showcase, Surface, TimelineEvent } from "./types";

export const LEVELS: readonly Level[] = ["production", "implemented", "proposed", "research"];
export const SURFACES: readonly Surface[] = ["accounts", "propagation", "consensus", "programs"];

export const LEVEL_TEXT: Readonly<Record<Level, string>> = dict({
  production: ["En production", "In production"],
  implemented: ["Implémenté, non activé", "Implemented, not activated"],
  proposed: ["Proposé", "Proposed"],
  research: ["Recherche", "Research"],
});

export const SURFACE_TEXT: Readonly<Record<Surface, string>> = dict({
  accounts: ["Comptes et transactions", "Accounts and transactions"],
  propagation: ["Propagation des blocs", "Block propagation"],
  consensus: ["Consensus", "Consensus"],
  programs: ["Programmes", "Programs"],
  standards: ["Normes", "Standards"],
});

export const CHAIN_TEXT: Record<string, string> = {
  solana: "Solana",
  nist: "NIST",
  algorand: "Algorand",
  near: "NEAR",
  liquid: "Liquid",
  sui: "Sui",
  ethereum: "Ethereum",
  bitcoin: "Bitcoin",
  bnb: "BNB Chain",
  xrpl: "XRP Ledger",
  hyperliquid: "Hyperliquid",
  zcash: "Zcash",
};

export type Matrix = Record<Surface, Record<Level, Measure[]>>;

/** Measures of one chain, by surface (rows) and level (columns). */
export function matrix(measures: Measure[], chain: string): Matrix {
  const m = {} as Matrix;
  for (const s of [...SURFACES, "standards" as const]) {
    m[s] = { production: [], implemented: [], proposed: [], research: [] };
  }
  for (const x of measures) if (x.chain === chain) m[x.surface][x.level].push(x);
  return m;
}

/** Highest level reached on a surface, or `null` if nothing is recorded.
 * A gap (exposed surface without any measure) is not a level reached. */
export function furthest(row: Record<Level, Measure[]>): Level | null {
  return LEVELS.find((l) => row[l].some((m) => !m.gap)) ?? null;
}

/** Surfaces of the Solana matrix on the home page. */
const onMatrix = (m: Measure) => m.chain === "solana" && (SURFACES as readonly string[]).includes(m.surface);

/** Everything not in the Solana matrix (other chains, standards bodies, and
 * any Solana measure outside the four surfaces), most advanced first. */
export function elsewhere(state: ProtocolState): Measure[] {
  const rank = (l: Level) => LEVELS.indexOf(l);
  return state.measures
    .filter((m) => !onMatrix(m))
    .sort((a, b) => rank(a.level) - rank(b.level) || a.chain.localeCompare(b.chain));
}

/** Measures citing a showcase (back-links from the figures). */
export function citing(state: ProtocolState, showcase: string): Measure[] {
  return state.measures.filter((m) => m.showcases.includes(showcase));
}

const INPUTS = dict({
  "/tps": ["TPS", "TPS"],
  "/validators": ["validateurs", "validators"],
  "/retention_days": ["jours de rétention", "days of retention"],
  "/migration/accounts": ["comptes", "accounts"],
  "/migration/tps": ["TPS", "TPS"],
  "/migration/reserved_share_permille": ["‰ du débit réservés", "‰ of throughput reserved"],
});

/** Illustrative user inputs of a showcase (not parameters): shown as such. */
export function inputs(sc: Showcase): string[] {
  const req: Json | undefined = sc.variants[0]?.request;
  if (req === undefined) return [];
  const out: string[] = [];
  for (const [path, unit] of Object.entries(INPUTS)) {
    const v = pointer(req, path);
    if (typeof v === "number" || typeof v === "bigint") out.push(`${formatInt(v)} ${unit}`);
  }
  return out;
}

/** Steps already taken (oldest first) and deadlines announced (soonest first). */
export function timeline(state: ProtocolState): { done: TimelineEvent[]; targets: TimelineEvent[] } {
  return {
    done: state.events.filter((e) => e.kind === "done"),
    targets: state.events.filter((e) => e.kind === "target"),
  };
}

/** Steps taken within `days` before the survey date, newest first. */
export function recent(state: ProtocolState, days: number): TimelineEvent[] {
  const end = Date.parse(state.meta.retrieved);
  const start = end - days * 86_400_000;
  // A `YYYY-MM` date counts from the first of its month.
  const at = (d: string) => Date.parse(d.length === 7 ? `${d}-01` : d);
  return timeline(state)
    .done.filter((e) => at(e.date) >= start && at(e.date) <= end)
    .reverse();
}

/** The last day a deadline covers: the day itself, the end of its month, or
 * the end of its year. */
export function deadlineEnd(date: string): string {
  if (date.length === 4) return `${date}-12-31`;
  if (date.length === 7) {
    const [y, m] = date.split("-").map(Number);
    if (y === undefined || m === undefined) return date;
    // Day 0 of the next month is the last day of this one.
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${date}-${String(last).padStart(2, "0")}`;
  }
  return date;
}

/** A deadline whose period has ended by `today` (`YYYY-MM-DD`). The survey
 * only records it as announced: its activation must be checked again. */
export const overdue = (e: TimelineEvent, today: string): boolean => e.kind === "target" && deadlineEnd(e.date) < today;

/** The visitor's date, `YYYY-MM-DD` (UTC). */
export const today = (): string => new Date().toISOString().slice(0, 10);

/** The first announced deadline of a chain. */
export const nextTarget = (state: ProtocolState, chain: string): TimelineEvent | undefined =>
  timeline(state).targets.find((e) => e.chain === chain);

export interface ChainRow {
  chain: string;
  /** The furthest level any of its measures reached (gaps excluded). */
  top: Level;
  /** The measures at that level: what the level is reached for. */
  reached: Measure[];
  /** Its first announced deadline, if any. */
  next: TimelineEvent | undefined;
}

/** One row per network (standards bodies aside), Solana first, then by level
 * reached: the comparison "one question per network". A network counts as
 * in production as soon as one measure is, for whatever use: the row says
 * which. */
export function chainRows(state: ProtocolState): ChainRow[] {
  const chains = [...new Set(state.measures.filter((m) => m.surface !== "standards").map((m) => m.chain))];
  const rows = chains.flatMap((chain): ChainRow[] => {
    const ms = state.measures.filter((m) => m.chain === chain && m.surface !== "standards" && !m.gap);
    const top = LEVELS.find((l) => ms.some((m) => m.level === l));
    if (top === undefined) return [];
    return [{ chain, top, reached: ms.filter((m) => m.level === top), next: nextTarget(state, chain) }];
  });
  const rank = (r: ChainRow) => (r.chain === "solana" ? -1 : LEVELS.indexOf(r.top));
  return rows.sort((a, b) => rank(a) - rank(b));
}

/** Chains present in the timeline, in order of first appearance. */
export function timelineChains(state: ProtocolState): string[] {
  return [...new Set(state.events.map((e) => e.chain))];
}
