// Provenance badges (CLAUDE.md §6, FR-12). `badgeModel` is pure and tested;
// `renderBadge` turns it into DOM.

import { formatBytes, formatInt } from "./format";
import type { ClaimStatus, Param, Provenance, SourceRef, Trace } from "./types";

export const PROVENANCE_HELP: Record<Provenance, string> = {
  spec: "norme ou spécification",
  paper: "publication",
  measured: "mesuré sur notre banc",
  assumption: "hypothèse",
};

export interface BadgeSource {
  id: string;
  value: string;
  provenance: Provenance;
  toVerify: boolean;
  retrieved: string;
  url?: string;
  note?: string;
}

export interface BadgeModel {
  /** `input` when the value depends on no parameter (user input). */
  kind: Provenance | "input";
  text: string;
  toVerify: boolean;
  help: string;
  sources: BadgeSource[];
}

function paramValue(p: Param): string {
  switch (p.unit) {
    case "bytes":
      return formatBytes(p.value);
    case "ns":
      return `${formatInt(p.value)} ns`;
    case "permille":
      return `${formatInt(p.value)} ‰`;
    case "bps":
      return `${formatInt(p.value)} bit/s`;
    case "count":
      return formatInt(p.value);
  }
}

function toSource(p: Param): BadgeSource {
  return {
    id: p.id,
    value: paramValue(p),
    provenance: p.provenance,
    toVerify: p.status === "to_verify",
    retrieved: p.retrieved,
    ...(p.source === undefined ? {} : { url: p.source }),
    ...(p.note === undefined ? {} : { note: p.note }),
  };
}

// Weakest first, as in pqcost-core's `Provenance` ordering.
const RANK: Record<Provenance, number> = { assumption: 0, paper: 1, measured: 2, spec: 3 };

/** Provenance of a set of values (a chart): weakest label, any to_verify,
 * union of the parameters. Same rule as `Trace::merge` in the core. */
export function mergeTraces(traces: Trace[]): Trace {
  const params = new Map<string, Param>();
  let weakest: Provenance | null = null;
  let toVerify = false;
  for (const t of traces) {
    toVerify ||= t.to_verify;
    if (t.weakest !== null && (weakest === null || RANK[t.weakest] < RANK[weakest])) weakest = t.weakest;
    for (const p of t.params) if (!params.has(p.id)) params.set(p.id, p);
  }
  return { weakest, to_verify: toVerify, params: [...params.values()] };
}

/** Short text of a trace, for table cells. */
export function traceText(t: Trace): string {
  return badgeModel(t).text;
}

export function badgeModel(trace: Trace): BadgeModel {
  const kind = trace.weakest ?? "input";
  const help =
    kind === "input"
      ? "valeur saisie, sans paramètre"
      : `provenance la plus faible : ${PROVENANCE_HELP[kind]}`;
  return {
    kind,
    text: trace.to_verify ? `${kind} · à vérifier` : kind,
    toVerify: trace.to_verify,
    help,
    sources: trace.params.map(toSource),
  };
}

export function paramBadgeModel(p: Param): BadgeModel {
  return badgeModel({ weakest: p.provenance, to_verify: p.status === "to_verify", params: [p] });
}

export const CLAIM_TEXT: Record<ClaimStatus, string> = { read: "lu", to_verify: "à vérifier" };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== undefined) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function link(url: string, text: string): HTMLAnchorElement {
  const a = el("a", undefined, text);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

/** A `<details>` badge: the summary is the label, the body lists the sources. */
export function renderBadge(m: BadgeModel): HTMLElement {
  const d = el("details", `badge badge--${m.kind}${m.toVerify ? " badge--to-verify" : ""}`);
  const s = el("summary", undefined, m.text);
  s.title = m.help;
  d.append(s);
  const ul = el("ul", "badge__sources");
  for (const src of m.sources) {
    const li = el("li");
    li.append(el("code", undefined, src.id), ` = ${src.value} · ${src.provenance}`);
    if (src.toVerify) li.append(" · ", el("strong", undefined, "à vérifier"));
    li.append(` · relevé le ${src.retrieved}`);
    if (src.url !== undefined) li.append(" · ", link(src.url, "source"));
    if (src.note !== undefined) li.append(el("p", "badge__note", src.note));
    ul.append(li);
  }
  if (m.sources.length === 0) ul.append(el("li", undefined, "Valeur saisie, aucun paramètre."));
  d.append(ul);
  return d;
}

/** Status of a claim of the protocol state, with its clickable sources. */
export function renderClaim(status: ClaimStatus, sources: SourceRef[], retrieved: string): HTMLElement {
  const d = el("details", `badge badge--claim-${status}`);
  d.append(el("summary", undefined, CLAIM_TEXT[status]));
  const ul = el("ul", "badge__sources");
  for (const s of sources) {
    const li = el("li");
    li.append(s.url === undefined ? s.label : link(s.url, s.label));
    ul.append(li);
  }
  ul.append(el("li", undefined, `relevé le ${retrieved}`));
  d.append(ul);
  return d;
}
