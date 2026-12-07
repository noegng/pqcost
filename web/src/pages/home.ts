// Home page: the state of the protocols (FR-15 to FR-18, FR-72). What changed
// lately, each Solana surface by level, the dated timeline, then the model
// figures that size each change. No number is computed here.

import { externalLink, h } from "../dom";
import { fieldLabel, showField, traceFor } from "../fields";
import { formatDate } from "../format";
import {
  CHAIN_TEXT,
  citing,
  elsewhere,
  furthest,
  inputs,
  LEVEL_TEXT,
  LEVELS,
  matrix,
  recent,
  SURFACE_TEXT,
  SURFACES,
  timeline,
  timelineChains,
} from "../home-model";
import { pointer } from "../json";
import { badgeModel, PROVENANCE_HELP, renderBadge, renderClaim } from "../provenance";
import type { Measure, ProtocolState, Provenance, Showcase, TimelineEvent } from "../types";

// Order of the figures: from what is live today to what is still open.
const SHOWCASE_ORDER = ["tx-limits", "key-transport", "account-migration", "quorum-certificate"];
const RECENT_DAYS = 30;

const chainName = (c: string) => CHAIN_TEXT[c] ?? c;

/** Section label: mono text on a tinted block, after an asterisk. */
const tag = (text: string) => h("p", { class: "tag" }, h("span", { "aria-hidden": "true" }, "✳"), text);

/** Two-tone heading: the second part in the softer ink. */
function heading(id: string, strong: string, soft: string): HTMLElement {
  return h("h2", { id, class: "display" }, strong, " ", h("span", { class: "soft" }, soft));
}

function measureCard(m: Measure, state: ProtocolState): HTMLElement {
  const figures = m.showcases
    .map((id) => state.showcases[id])
    .filter((s): s is Showcase => s !== undefined);
  return h(
    "article",
    { class: `measure measure--${m.gap ? "gap" : m.level}`, id: `m-${m.id}` },
    h("h4", null, m.gap ? h("span", { class: "gap-tag" }, "Lacune · ") : null, m.title),
    h("p", { class: "measure__meta" }, m.since === undefined ? "" : `depuis ${formatDate(m.since)} · `, renderClaim(m.status, m.sources, m.retrieved)),
    h("p", { class: "measure__summary" }, m.summary),
    figures.length === 0
      ? null
      : h(
          "p",
          { class: "measure__figures" },
          "Chiffré : ",
          ...figures.flatMap((s, i) => [i > 0 ? " · " : "", h("a", { href: `#fig-${s.id}` }, s.title)]),
        ),
  );
}

function hero(state: ProtocolState): HTMLElement {
  const read = state.measures.filter((m) => m.status === "read").length;
  const { done, targets } = timeline(state);
  return h(
    "section",
    { class: "hero", "aria-labelledby": "hero-title" },
    h(
      "div",
      { class: "hero__copy" },
      h("p", { class: "kicker" }, `Relevé du ${formatDate(state.meta.retrieved)}`),
      h(
        "p",
        { class: "facts" },
        `${state.measures.length} mesures · ${read} relues dans la source primaire · ${done.length} étapes datées · ${targets.length} échéances annoncées`,
      ),
      h(
        "h1",
        { id: "hero-title", class: "display display--hero" },
        "Les blockchains passent au post-quantique, ",
        h("span", { class: "soft" }, "surface par surface."),
      ),
      h(
        "p",
        { class: "lede" },
        "Ce que Solana et les autres chaînes ont déjà activé, implémenté, annoncé avec une date, ou laissent à la recherche. Chaque affirmation renvoie à sa source ; chaque chiffre vient du modèle pqcost.",
      ),
      h(
        "p",
        { class: "actions" },
        h("a", { class: "button button--solid", href: "#chronologie" }, "Voir la chronologie"),
        h("a", { class: "button button--ghost", href: "#solana" }, "Solana, surface par surface"),
      ),
    ),
  );
}

/** A month-precision deadline means "by the end of that month". */
function eventDate(e: TimelineEvent): string {
  if (e.kind === "done") return formatDate(e.date);
  return e.date.length === 7 ? `d'ici fin ${formatDate(e.date)}` : `d'ici le ${formatDate(e.date)}`;
}

function eventLine(e: TimelineEvent): HTMLElement {
  return h(
    "li",
    { class: `event event--${e.kind}`, "data-chain": e.chain },
    h("time", { datetime: e.date }, eventDate(e)),
    h(
      "div",
      null,
      h("p", { class: "event__chain" }, chainName(e.chain), e.kind === "target" ? h("span", { class: "event__kind" }, " · échéance annoncée") : null),
      h("p", { class: "event__title" }, e.title),
      h(
        "p",
        { class: "event__meta" },
        renderClaim(e.status, e.sources, e.retrieved),
        e.measures[0] === undefined ? null : h("a", { href: `#m-${e.measures[0]}`, class: "event__link" }, "voir la mesure"),
      ),
    ),
  );
}

function recentSection(state: ProtocolState): HTMLElement | null {
  const items = recent(state, RECENT_DAYS);
  if (items.length === 0) return null;
  return h(
    "section",
    { id: "nouveau", class: "band", "aria-labelledby": "nouveau-title" },
    tag("Depuis un mois"),
    heading("nouveau-title", "Ce qui a bougé", `dans les ${RECENT_DAYS} jours avant le relevé.`),
    h(
      "div",
      { class: "news" },
      ...items.map((e) =>
        h(
          "article",
          { class: "news__card" },
          h("p", { class: "news__head" }, h("span", null, chainName(e.chain)), h("time", { datetime: e.date }, formatDate(e.date))),
          h("h3", null, e.title),
          h(
            "p",
            { class: "news__sources" },
            renderClaim(e.status, e.sources, e.retrieved),
            " ",
            ...e.sources.flatMap((s, i) => [i > 0 ? " · " : "", s.url === undefined ? s.label : externalLink(s.url, s.label)]),
          ),
        ),
      ),
    ),
  );
}

/** Summary of the Solana row, read off the state rather than written by hand. */
function solanaIntro(state: ProtocolState): string {
  const solana = state.measures.filter((m) => m.chain === "solana" && !m.gap);
  const live = solana.filter((m) => m.level === "production" && m.surface !== "standards");
  const built = new Set(solana.filter((m) => m.level === "implemented").map((m) => SURFACE_TEXT[m.surface].toLowerCase()));
  const lastTarget = timeline(state).targets.filter((e) => e.chain === "solana").at(-1);
  return [
    "Les quatre surfaces sont celles qu'identifie Anza.",
    `Sur le mainnet : ${live.length} mesure${live.length > 1 ? "s" : ""} en production (${live.map((m) => m.title).join(" ; ")}).`,
    built.size === 0 ? "" : `Implémenté, non activé : ${[...built].join(", ")}.`,
    lastTarget === undefined ? "" : `Dernière échéance annoncée : ${eventDate(lastTarget)}.`,
  ]
    .filter((x) => x !== "")
    .join(" ");
}

function solanaSection(state: ProtocolState): HTMLElement {
  const m = matrix(state.measures, "solana");
  const table = h(
    "table",
    { class: "matrix" },
    h("thead", null, h("tr", null, h("th", { scope: "col" }, "Surface exposée"), ...LEVELS.map((l) => h("th", { scope: "col" }, LEVEL_TEXT[l])))),
    h(
      "tbody",
      null,
      ...SURFACES.map((s) => {
        const row = m[s];
        const top = furthest(row);
        return h(
          "tr",
          null,
          h(
            "th",
            { scope: "row" },
            h("span", { class: "matrix__surface" }, SURFACE_TEXT[s]),
            h("span", { class: `reach reach--${top ?? "none"}` }, top === null ? "rien de relevé" : `au plus : ${LEVEL_TEXT[top].toLowerCase()}`),
          ),
          ...LEVELS.map((l) =>
            h(
              "td",
              { "data-level": LEVEL_TEXT[l], class: row[l].length === 0 ? "empty" : "" },
              ...(row[l].length === 0 ? [h("span", { class: "none" }, "—")] : row[l].map((x) => measureCard(x, state))),
            ),
          ),
        );
      }),
    ),
  );
  return h(
    "section",
    { id: "solana", class: "band", "aria-labelledby": "solana-title" },
    tag("Solana"),
    heading("solana-title", "Quatre surfaces exposées,", "chacune à son niveau."),
    h("p", { class: "intro" }, solanaIntro(state)),
    h("div", { class: "matrix-wrap" }, table),
  );
}

function timelineSection(state: ProtocolState): HTMLElement {
  const { done, targets } = timeline(state);
  const list = h(
    "ol",
    { class: "timeline" },
    ...done.map(eventLine),
    h(
      "li",
      { class: "timeline__now", "aria-label": `Date du relevé : ${formatDate(state.meta.retrieved)}` },
      h("span", null, `Relevé du ${formatDate(state.meta.retrieved)}`),
    ),
    ...targets.map(eventLine),
  );
  const chains = timelineChains(state);
  const buttons = ["all", ...chains].map((c) =>
    h("button", { type: "button", class: "filter", "data-chain": c, "aria-pressed": c === "all" ? "true" : "false" }, c === "all" ? "Toutes" : chainName(c)),
  );
  const filters = h("div", { class: "filters", role: "group", "aria-label": "Filtrer par chaîne" }, ...buttons);
  filters.addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button.filter");
    if (b === null) return;
    const chain = b.dataset["chain"] ?? "all";
    for (const x of buttons) x.setAttribute("aria-pressed", String(x === b));
    for (const li of list.querySelectorAll<HTMLElement>("li.event")) li.hidden = chain !== "all" && li.dataset["chain"] !== chain;
  });
  return h(
    "section",
    { id: "chronologie", class: "band band--dark", "aria-labelledby": "chronologie-title" },
    tag("Chronologie"),
    heading("chronologie-title", "Des annonces aux échéances,", "daté et sourcé."),
    h(
      "p",
      { class: "intro" },
      "Au-dessus du trait : ce qui s'est produit. En dessous : les dates que les projets se sont fixées, qui restent des annonces tant qu'elles ne sont pas tenues.",
    ),
    filters,
    list,
  );
}

function showcaseBlock(sc: Showcase, state: ProtocolState): HTMLElement {
  const head = h("tr", null, h("th", { scope: "col" }, "Variante"), ...sc.highlight.map((p) => h("th", { scope: "col" }, fieldLabel(p, sc.variants[0]?.result))));
  const rows = sc.variants.map((v) =>
    h(
      "tr",
      null,
      h("th", { scope: "row" }, v.label),
      ...sc.highlight.map((p) => {
        const shown = showField(p, pointer(v.result, p));
        const trace = traceFor(v.result, p);
        return h(
          "td",
          { "data-label": fieldLabel(p, v.result), class: `tone--${shown.tone}` },
          h("span", { class: "value" }, shown.text),
          trace === undefined ? null : renderBadge(badgeModel(trace)),
        );
      }),
    ),
  );
  const ins = inputs(sc);
  const measures = citing(state, sc.id);
  return h(
    "article",
    { class: "figure-block", id: `fig-${sc.id}` },
    h("h3", null, sc.title),
    h("p", { class: "question" }, sc.question),
    ins.length === 0 ? null : h("p", { class: "inputs" }, "Entrées d'illustration (saisies, ce ne sont pas des paramètres) : ", ins.join(" · "), "."),
    h("div", { class: "table-wrap" }, h("table", { class: "figures" }, h("thead", null, head), h("tbody", null, ...rows))),
    h(
      "p",
      { class: "measure__figures" },
      "Mesures concernées : ",
      ...measures.flatMap((m, i) => [i > 0 ? " · " : "", h("a", { href: `#m-${m.id}` }, `${chainName(m.chain)} — ${m.title}`)]),
    ),
  );
}

function figuresSection(state: ProtocolState): HTMLElement {
  const ids = [...SHOWCASE_ORDER, ...Object.keys(state.showcases).filter((id) => !SHOWCASE_ORDER.includes(id))];
  return h(
    "section",
    { id: "chiffres", class: "band", "aria-labelledby": "chiffres-title" },
    tag("Chiffré par le modèle"),
    heading("chiffres-title", "Ce que chaque évolution change,", "en octets et en transactions."),
    h(
      "p",
      { class: "intro" },
      "Chaque tableau est calculé à l'ouverture de la page par pqcost-core (WebAssembly), à partir des paramètres sourcés. Cliquez sur un badge pour voir les paramètres utilisés et leurs sources.",
    ),
    ...ids.map((id) => state.showcases[id]).filter((s): s is Showcase => s !== undefined).map((s) => showcaseBlock(s, state)),
  );
}

function elsewhereIntro(state: ProtocolState): string {
  const pending = elsewhere(state).filter((m) => m.status === "to_verify");
  if (pending.length === 0) return "Toutes les affirmations ont été relues dans leur source primaire.";
  return `Relu dans les annonces et notes de version des projets, sauf ${pending.length} mesure${pending.length > 1 ? "s" : ""} encore « à vérifier » : ${pending.map((m) => `${chainName(m.chain)}, ${m.title}`).join(" ; ")}.`;
}

function elsewhereSection(state: ProtocolState): HTMLElement {
  const rows = elsewhere(state).map((m) =>
    h(
      "tr",
      { id: `m-${m.id}` },
      h("td", { "data-label": "Acteur" }, h("span", { class: "chain" }, chainName(m.chain))),
      h("td", { "data-label": "Mesure" }, h("strong", null, m.title), h("br"), h("span", { class: "measure__summary" }, m.summary)),
      h("td", { "data-label": "Niveau" }, h("span", { class: `level level--${m.level}` }, LEVEL_TEXT[m.level])),
      h("td", { "data-label": "Depuis" }, m.since === undefined ? "—" : formatDate(m.since)),
      h("td", { "data-label": "Statut" }, renderClaim(m.status, m.sources, m.retrieved)),
    ),
  );
  return h(
    "section",
    { id: "ailleurs", class: "band", "aria-labelledby": "ailleurs-title" },
    tag("Normes et autres chaînes"),
    heading("ailleurs-title", "Ailleurs,", "qui a déjà basculé."),
    h("p", { class: "intro" }, elsewhereIntro(state)),
    h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "elsewhere" },
        h("thead", null, h("tr", null, ...["Acteur", "Mesure", "Niveau", "Depuis", "Statut"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, ...rows),
      ),
    ),
  );
}

function legend(): HTMLElement {
  const items = (Object.keys(PROVENANCE_HELP) as Provenance[]).map((p) =>
    h("li", null, h("span", { class: `chip badge--${p}` }, p), ` ${PROVENANCE_HELP[p]}`),
  );
  return h(
    "section",
    { id: "methode", class: "band", "aria-labelledby": "methode-title" },
    tag("Méthode"),
    heading("methode-title", "Lire les badges,", "et ce qu'ils garantissent."),
    h(
      "ul",
      { class: "legend" },
      ...items,
      h("li", null, h("span", { class: "chip badge--input" }, "input"), " valeur saisie, sans paramètre"),
      h("li", null, h("span", { class: "chip chip--dashed" }, "· à vérifier"), " au moins un paramètre n'a pas encore été confirmé dans sa source primaire"),
      h("li", null, h("span", { class: "chip badge--claim-read" }, "lu"), " / ", h("span", { class: "chip chip--dashed badge--claim-to_verify" }, "à vérifier"), " affirmation relue dans la source primaire, ou connue par une source secondaire"),
    ),
    h("p", { class: "intro" }, "Un chiffre affiché porte la provenance la plus faible des paramètres dont il dépend. Aucun chiffre n'est écrit dans l'interface : tout vient du modèle."),
  );
}

export function renderHome(app: HTMLElement, state: ProtocolState): void {
  const news = recentSection(state);
  app.replaceChildren(
    hero(state),
    ...(news === null ? [] : [news]),
    solanaSection(state),
    timelineSection(state),
    figuresSection(state),
    elsewhereSection(state),
    legend(),
  );
}
