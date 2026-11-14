// Home page "Où en sont les protocoles" (FR-15 to FR-17, FR-72): the state of
// the protocols first, each measure tied to the model figures that size it.

import { h } from "../dom";
import { fieldLabel, showField, traceFor } from "../fields";
import {
  CHAIN_TEXT,
  citing,
  elsewhere,
  furthest,
  inputs,
  LEVEL_TEXT,
  LEVELS,
  matrix,
  SURFACE_TEXT,
  SURFACES,
} from "../home-model";
import { pointer } from "../json";
import { badgeModel, PROVENANCE_HELP, renderBadge, renderClaim } from "../provenance";
import type { Measure, ProtocolState, Provenance, Showcase } from "../types";

// Order of the figures: from what is live today to what is still open.
const SHOWCASE_ORDER = ["tx-limits", "key-transport", "account-migration", "quorum-certificate"];

const chainName = (c: string) => CHAIN_TEXT[c] ?? c;

function measureCard(m: Measure, state: ProtocolState): HTMLElement {
  const figures = m.showcases
    .map((id) => state.showcases[id])
    .filter((s): s is Showcase => s !== undefined);
  return h(
    "article",
    { class: `measure measure--${m.gap ? "gap" : m.level}`, id: `m-${m.id}` },
    h("h4", null, m.gap ? h("span", { class: "gap-tag" }, "Lacune · ") : null, m.title),
    h(
      "p",
      { class: "measure__meta" },
      m.since === undefined ? "" : `depuis ${m.since} · `,
      renderClaim(m.status, m.sources, m.retrieved),
    ),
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

function solanaSection(state: ProtocolState): HTMLElement {
  const m = matrix(state.measures, "solana");
  const table = h(
    "table",
    { class: "matrix" },
    h(
      "thead",
      null,
      h("tr", null, h("th", { scope: "col" }, "Surface exposée"), ...LEVELS.map((l) => h("th", { scope: "col" }, LEVEL_TEXT[l]))),
    ),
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
            h("span", null, SURFACE_TEXT[s]),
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
    { id: "solana", "aria-labelledby": "solana-title" },
    h("h2", { id: "solana-title" }, "Solana : où en est chaque surface exposée"),
    h(
      "p",
      null,
      "Les quatre surfaces sont celles qu'identifie Anza. Constat du relevé (docs/etat-des-lieux.md) : la seule mesure de niveau protocole active est le format de transaction v1, plus grand, qui fait de la place sans rien protéger par lui-même ; aucune signature post-quantique ne protège encore les comptes, la propagation ou le consensus. Les chiffres sont dans les tableaux plus bas.",
    ),
    h("div", { class: "matrix-wrap" }, table),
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
    { id: "chiffres", "aria-labelledby": "chiffres-title" },
    h("h2", { id: "chiffres-title" }, "Ce que chaque évolution change, chiffré par le modèle"),
    h(
      "p",
      null,
      "Chaque tableau est calculé à l'ouverture de la page par pqcost-core (WebAssembly), à partir des paramètres sourcés. Cliquez sur un badge pour voir les paramètres utilisés et leurs sources.",
    ),
    ...ids.map((id) => state.showcases[id]).filter((s): s is Showcase => s !== undefined).map((s) => showcaseBlock(s, state)),
  );
}

function elsewhereSection(state: ProtocolState): HTMLElement {
  const rows = elsewhere(state).map((m) =>
    h(
      "tr",
      { id: `m-${m.id}` },
      h("td", { "data-label": "Acteur" }, chainName(m.chain)),
      h("td", { "data-label": "Mesure" }, h("strong", null, m.title), h("br"), h("span", { class: "measure__summary" }, m.summary)),
      h("td", { "data-label": "Niveau" }, h("span", { class: `level level--${m.level}` }, LEVEL_TEXT[m.level])),
      h("td", { "data-label": "Depuis" }, m.since ?? "—"),
      h("td", { "data-label": "Statut" }, renderClaim(m.status, m.sources, m.retrieved)),
    ),
  );
  return h(
    "section",
    { id: "ailleurs", "aria-labelledby": "ailleurs-title" },
    h("h2", { id: "ailleurs-title" }, "Normes et autres chaînes"),
    h("p", null, "Pour les autres chaînes, le relevé ne s'appuie encore que sur des sources secondaires : tout y est marqué « à vérifier » tant que les annonces des projets n'ont pas été relues."),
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
    { id: "methode", "aria-labelledby": "methode-title" },
    h("h2", { id: "methode-title" }, "Lire les badges"),
    h(
      "ul",
      { class: "legend" },
      ...items,
      h("li", null, h("span", { class: "chip badge--input" }, "input"), " valeur saisie, sans paramètre"),
      h("li", null, h("span", { class: "chip chip--dashed" }, "· à vérifier"), " au moins un paramètre n'a pas encore été confirmé dans sa source primaire"),
      h("li", null, h("span", { class: "chip badge--claim-read" }, "lu"), " / ", h("span", { class: "chip chip--dashed badge--claim-to_verify" }, "à vérifier"), " affirmation relue dans la source primaire, ou connue par une source secondaire"),
    ),
    h("p", null, "Un chiffre affiché porte la provenance la plus faible des paramètres dont il dépend. Aucun chiffre n'est écrit dans l'interface : tout vient du modèle."),
  );
}

export function renderHome(app: HTMLElement, state: ProtocolState): void {
  const read = state.measures.filter((m) => m.status === "read").length;
  app.replaceChildren(
    h(
      "section",
      { class: "intro" },
      h("h1", null, "Où en sont les protocoles post-quantiques ?"),
      h(
        "p",
        { class: "lede" },
        "Ce que les blockchains à haut débit ont déjà mis en place, implémenté, proposé ou seulement étudié contre la menace quantique, et ce que chaque évolution change en octets, en transactions et en temps.",
      ),
      h(
        "p",
        { class: "facts" },
        `Relevé du ${state.meta.retrieved} · ${state.measures.length} mesures · ${read} relues dans la source primaire, ${state.measures.length - read} à vérifier`,
      ),
      h(
        "nav",
        { class: "toc", "aria-label": "Sur cette page" },
        h("a", { href: "#solana" }, "Solana"),
        h("a", { href: "#chiffres" }, "Les chiffres"),
        h("a", { href: "#ailleurs" }, "Normes et autres chaînes"),
        h("a", { href: "#methode" }, "Lire les badges"),
      ),
    ),
    solanaSection(state),
    figuresSection(state),
    elsewhereSection(state),
    legend(),
  );
}
