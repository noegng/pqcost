// Charts (FR-11) with Observable Plot. Rules from the dataviz method: fixed
// categorical order (validated palette, light and dark), 2px lines, hollow
// markers as secondary encoding, tooltip on hover, a data table under each
// chart, no dual axis.

import * as Plot from "@observablehq/plot";
import { h } from "./dom";
import { CONSTRAINT_TEXT, type Constraint, type LoadPoint, type QcPoint, type SatRow } from "./explorer-model";
import { formatBytes, formatInt } from "./format";
import { dict, tr } from "./i18n";
import { badgeModel, mergeTraces, renderBadge, traceText } from "./provenance";
import type { Trace } from "./types";

const css = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** The 8 categorical slots, resolved for the current light/dark theme. */
export function palette(): string[] {
  return Array.from({ length: 8 }, (_, i) => css(`--series-${i + 1}`));
}

const ink = () => ({ fg: css("--fg"), muted: css("--muted"), bg: css("--bg"), line: css("--line") });

const BASIS_TEXT: Readonly<Record<string, string>> = dict({
  formula: ["formule", "formula"],
  published_point: ["point publié", "published point"],
  interpolated: ["interpolé", "interpolated"],
  upper_bound: ["borne supérieure", "upper bound"],
  beyond_published_range: ["au-delà des points publiés", "beyond the published points"],
});
const isBound = (b: string) => b === "upper_bound" || b === "beyond_published_range";

/** Every chart carries the provenance of all its points (CLAUDE.md §2.4, FR-12);
 * the data table gives it per row. */
function figure(title: string, caption: string, chart: Element, table: HTMLTableElement, traces: Trace[]): HTMLElement {
  // Present one localized chart name instead of Plot's English mark names.
  // The adjacent data table provides the individual values.
  const svg = chart.matches("svg") ? chart : chart.querySelector("svg.plot, svg[class^=plot-]");
  svg?.setAttribute("role", "img");
  svg?.setAttribute("aria-label", title);
  return h(
    "figure",
    { class: "chart" },
    h("figcaption", null, h("strong", null, title, " ", renderBadge(badgeModel(mergeTraces(traces)))), h("span", null, caption)),
    chart,
    h("details", { class: "chart__data" }, h("summary", null, tr("Voir les données", "View data")), h("div", { class: "table-wrap" }, table)),
  );
}

function dataTable(headers: string[], rows: string[][]): HTMLTableElement {
  return h(
    "table",
    { class: "data" },
    h("thead", null, h("tr", null, ...headers.map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", null, ...rows.map((r) => h("tr", null, ...r.map((c) => h("td", null, c))))),
  );
}

const base = (width: number) => ({
  width,
  height: Math.max(280, Math.min(420, Math.round(width * 0.55))),
  marginLeft: 70,
  marginRight: 20,
  marginBottom: 48,
  style: { background: "transparent", fontSize: "12px", color: ink().fg },
});

const bytesTick = (d: number) => formatBytes(d).split(" (")[0] ?? "";

/** Certificate size as a function of n (log-log), with BLS as a neutral reference. */
export function qcChart(title: string, caption: string, series: string[], pts: QcPoint[], reference: QcPoint[], width: number): HTMLElement {
  const k = ink();
  const refLabel = reference[0]?.series ?? "";
  const last = reference.at(-1);
  const chart = Plot.plot({
    ...base(width),
    x: { type: "log", label: tr("Validateurs (n)", "Validators (n)"), labelAnchor: "center", labelOffset: 40, grid: true },
    y: { type: "log", label: tr("Taille du certificat", "Certificate size"), grid: true, tickFormat: bytesTick },
    color: { domain: series, range: palette().slice(0, series.length), legend: true },
    marks: [
      Plot.line(reference, { x: "n", y: "bytes", stroke: k.muted, strokeWidth: 2 }),
      last === undefined ? null : Plot.text([last], { x: "n", y: "bytes", text: () => refLabel, dy: -8, textAnchor: "end", fill: k.muted }),
      Plot.line(pts, { x: "n", y: "bytes", stroke: "series", strokeWidth: 2 }),
      Plot.dot(pts.filter((p) => isBound(p.basis)), { x: "n", y: "bytes", stroke: "series", fill: k.bg, r: 4, strokeWidth: 2 }),
      Plot.tip(
        [...pts, ...reference],
        Plot.pointer({ fill: k.bg, stroke: k.line, 
          x: "n",
          y: "bytes",
          title: (p: QcPoint) => `${bytesTick(p.bytes)}\n${p.series}\nn = ${formatInt(p.n)} · ${BASIS_TEXT[p.basis] ?? p.basis}`,
        }),
      ),
    ],
  });
  const all = [...reference, ...pts];
  const rows = all.map((p) => [p.series, formatInt(p.n), formatBytes(p.bytes), BASIS_TEXT[p.basis] ?? p.basis, traceText(p.trace)]);
  return figure(title, caption, chart, dataTable([tr("Série", "Series"), "n", tr("Taille", "Size"), tr("Base du calcul", "Basis"), "Provenance"], rows), all.map((p) => p.trace));
}

const CONSTRAINTS: Constraint[] = ["network", "disk", "cpu"];

/** Saturation frontier per scheme: one dot per constraint (log TPS). */
export function saturationChart(rows: SatRow[], width: number): HTMLElement {
  const k = ink();
  const known = rows.filter((r) => r.maxTps !== null);
  const unknown = rows.filter((r) => r.status === "unknown");
  const domain = CONSTRAINTS.map((c) => CONSTRAINT_TEXT[c]);
  const schemes = [...new Set(rows.map((r) => r.scheme))];
  const unknownCpu = new Set(unknown.map((r) => r.scheme));
  const narrow = width < 560;
  // Short scheme names; an unknown CPU cost is part of the row label, so it
  // never overlaps the dots.
  const rowLabel = (d: string) => `${d.replace(/ \(.*\)$/, "")}${unknownCpu.has(d) ? " · CPU ?" : ""}`;
  const chart = Plot.plot({
    ...base(width),
    height: 40 + schemes.length * 44,
    marginLeft: narrow ? 128 : 190,
    x: { type: "log", label: tr("TPS maximal soutenable", "Maximum sustainable TPS"), labelAnchor: "center", labelOffset: 40, grid: true, ticks: narrow ? 3 : 5, tickFormat: (d: number) => formatInt(d) },
    y: { domain: schemes, label: null, tickFormat: rowLabel },
    color: { domain, range: palette().slice(0, 3), legend: true },
    marks: [
      Plot.ruleY(schemes, { stroke: k.line }),
      // Hollow dot per constraint, then a filled one on the limiting factor
      // (a literal colour cannot share the categorical fill channel).
      Plot.dot(known, { x: "maxTps", y: "scheme", stroke: (r: SatRow) => CONSTRAINT_TEXT[r.constraint], fill: k.bg, r: 5, strokeWidth: 2 }),
      Plot.dot(known.filter((r) => r.limiting), { x: "maxTps", y: "scheme", stroke: (r: SatRow) => CONSTRAINT_TEXT[r.constraint], fill: (r: SatRow) => CONSTRAINT_TEXT[r.constraint], r: 7, strokeWidth: 2 }),
      Plot.tip(known, Plot.pointer({ fill: k.bg, stroke: k.line,  x: "maxTps", y: "scheme", title: (r: SatRow) => `${r.maxTps === null ? "—" : formatInt(r.maxTps)} TPS\n${r.scheme} · ${CONSTRAINT_TEXT[r.constraint]}${r.limiting ? tr(" (facteur limitant)", " (limiting factor)") : ""}` })),
    ],
  });
  const table = dataTable(
    [tr("Schéma", "Scheme"), tr("Contrainte", "Constraint"), tr("TPS max.", "Max TPS"), tr("Limitant", "Limiting"), "Provenance"],
    rows.map((r) => [r.scheme, CONSTRAINT_TEXT[r.constraint], r.maxTps === null ? (r.status === "unknown" ? tr("inconnu", "unknown") : tr("non contraignant", "not binding")) : formatInt(r.maxTps), r.limiting ? tr("oui", "yes") : "", traceText(r.trace)]),
  );
  return figure(
    tr("Frontière de saturation par schéma", "Saturation frontier per scheme"),
    tr(
      "Un point par contrainte ; le point plein est le facteur limitant. « CPU ? » : temps de vérification non publié, la contrainte CPU est inconnue. Échelle logarithmique.",
      "One dot per constraint; the filled dot is the limiting factor. “CPU ?”: verification time not published, the CPU constraint is unknown. Logarithmic scale.",
    ),
    chart,
    table,
    rows.map((r) => r.trace),
  );
}

/** One measure (bandwidth or ledger) as a function of TPS, per scheme. */
export function loadChart(pts: LoadPoint[], series: string[], field: "bandwidthBytesPerS" | "ledgerBytes", title: string, unit: string, currentTps: number, width: number, note = ""): HTMLElement {
  const k = ink();
  const chart = Plot.plot({
    ...base(width),
    x: { label: "TPS", labelAnchor: "center", labelOffset: 40, grid: true, tickFormat: (d: number) => formatInt(d) },
    y: { label: unit, grid: true, tickFormat: bytesTick },
    color: { domain: series, range: palette().slice(0, series.length), legend: true },
    marks: [
      Plot.ruleX([currentTps], { stroke: k.muted }),
      Plot.line(pts, { x: "tps", y: field, stroke: "series", strokeWidth: 2 }),
      Plot.tip(pts, Plot.pointer({ fill: k.bg, stroke: k.line,  x: "tps", y: field, title: (p: LoadPoint) => `${bytesTick(p[field])}${field === "bandwidthBytesPerS" ? "/s" : ""}\n${p.series}\n${formatInt(p.tps)} TPS` })),
    ],
  });
  const traceOf = (p: LoadPoint) => (field === "bandwidthBytesPerS" ? p.bandwidthTrace : p.ledgerTrace);
  const table = dataTable([tr("Schéma", "Scheme"), "TPS", title, "Provenance"], pts.map((p) => [p.series, formatInt(p.tps), formatBytes(p[field]), traceText(traceOf(p))]));
  return figure(title, `${tr("Le trait vertical marque le TPS choisi.", "The vertical line marks the chosen TPS.")}${note}`, chart, table, pts.map(traceOf));
}
