// Home page: the state of the protocols (FR-15 to FR-18, FR-72). The dated
// summary and the next steps first, then each Solana surface by level, the
// other networks, the news, the replay, the dated timeline and the model
// figures that size each change. No number is computed here.

import { sizeBar } from "../size-bar";
import { externalLink, h } from "../dom";
import { fieldLabel, showField, traceFor } from "../fields";
import { formatBytes, formatDate, formatDecimal, formatInt } from "../format";
import { dict, pick, tr } from "../i18n";
import {
  CHAIN_TEXT,
  chainRows,
  citing,
  elsewhere,
  furthest,
  inputs,
  LEVEL_TEXT,
  LEVELS,
  matrix,
  overdue,
  recent,
  SURFACE_TEXT,
  SURFACES,
  timeline,
  timelineChains,
  today,
} from "../home-model";
import { pointer } from "../json";
import { badgeModel, mergeTraces, CLAIM_TEXT, PROVENANCE_HELP, PROVENANCE_LABEL, renderBadge, renderClaim } from "../provenance";
import { percent, replayTrace, variantLabel } from "../replay-model";
import type { Measure, ProtocolState, Provenance, ReplayResult, Showcase, Step, TimelineEvent } from "../types";

// Order of the figures: from what is live today to what is still open.
const SHOWCASE_ORDER = ["tx-limits", "key-transport", "account-migration", "quorum-certificate"];
const RECENT_DAYS = 30;
// Deadlines quoted in the opening summary; the rest are under "What comes next".
const NEXT_IN_SUMMARY = 3;

const chainName = (c: string) => CHAIN_TEXT[c] ?? c;

function actorName(e: TimelineEvent): string {
  if (e.actor === "Neuf développeurs Bitcoin, à titre individuel") {
    return tr(e.actor, "Nine Bitcoin developers acting in a personal capacity");
  }
  return e.actor ?? chainName(e.chain);
}

/** Section label: mono text on a tinted block. */
const tag = (text: string) => h("p", { class: "tag" }, text);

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
    h("h4", null, m.gap ? h("span", { class: "gap-tag" }, tr("Lacune · ", "Gap · ")) : null, title(m)),
    h("p", { class: "measure__meta" }, m.since === undefined ? "" : `${tr("depuis", "since")} ${formatDate(m.since)} · `, renderClaim(m.status, m.sources, m.retrieved)),
    h("p", { class: "measure__summary" }, pick(m.summary, m.summary_en)),
    figures.length === 0
      ? null
      : h(
          "p",
          { class: "measure__figures" },
          tr("Chiffré : ", "Quantified: "),
          ...figures.flatMap((s, i) => [i > 0 ? " · " : "", h("a", { href: `#fig-${s.id}` }, pick(s.title, s.title_en))]),
        ),
  );
}

/** The page opens on its answer: the dated summary, each sentence tied to
 * its measure, then the chain's next announced deadline. The primer on
 * signatures and a short lexicon wait behind a disclosure. */
function hero(state: ProtocolState): HTMLElement {
  const syn = state.synthesis;
  const byId = new Map(state.measures.map((m) => [m.id, m]));
  const next = timeline(state).targets.slice(0, NEXT_IN_SUMMARY);
  const sentences = syn.sentences.map((x) => {
    // One link per sentence, to its main measure; that record cites the rest.
    const m = byId.get(x.measures[0] ?? "");
    return h(
      "li",
      null,
      pick(x.text, x.text_en),
      " ",
      m === undefined ? null : h("a", { class: "synthesis__ref", href: `#m-${m.id}`, "aria-label": `${tr("Voir la fiche", "See the record")} : ${title(m)}` }, tr("voir la fiche", "see the record")),
    );
  });
  return h(
    "section",
    { id: "haut", class: "hero", "aria-labelledby": "hero-title" },
    h(
      "div",
      { class: "hero__copy" },
      h("p", { class: "kicker" }, h("time", { datetime: state.meta.retrieved }, surveyOf(state))),
      h("h1", { id: "hero-title", class: "display display--hero", tabindex: "-1" }, pick(syn.question, syn.question_en)),
      h("ul", { class: "synthesis" }, ...sentences),
      next.length === 0 ? null : nextSteps(next),
      h(
        "p",
        { class: "actions" },
        h("a", { class: "button button--solid", href: "#ailleurs" }, tr("Comparer les réseaux", "Compare the networks")),
        h("a", { class: "button button--ghost", href: "#solana" }, tr("Solana en détail", "Solana in detail")),
      ),
      primer(),
    ),
  );
}

/** The soonest announced deadlines, across networks: who, when, what, and
 * where to check it. Each stays an announcement until it is observed. */
function nextSteps(events: TimelineEvent[]): HTMLElement {
  const now = today();
  return h(
    "div",
    { class: "next-step" },
    h("p", { class: "next-step__label" }, tr("Prochaines étapes annoncées (des annonces, pas encore des déploiements)", "Next announced steps (announcements, not yet deployments)")),
    h(
      "ul",
      { class: "next-step__list" },
      ...events.map((e) =>
        h(
          "li",
          null,
          h("strong", null, capital(deadlineWhen(e.date))),
          tr(` — ${actorName(e)} : `, ` — ${actorName(e)}: `),
          title(e),
          " ",
          renderClaim(e.status, e.sources, e.retrieved),
          overdue(e, now) ? h("strong", { class: "overdue" }, tr(" Échéance passée, activation à vérifier.", " Deadline passed, activation to be checked.")) : null,
        ),
      ),
    ),
    h("p", { class: "next-step__source" }, h("a", { href: "#suite" }, tr("toutes les prochaines étapes, avec leurs sources", "all next steps, with their sources"))),
  );
}

const sourceLinks = (sources: ProtocolState["measures"][number]["sources"]): Array<Node | string> =>
  sources.flatMap((s, i) => {
    const label = pick(s.label, s.label_en);
    return [i > 0 ? " · " : "", s.url === undefined ? label : externalLink(s.url, label)];
  });

/** The primer for a newcomer, and the words the page uses. */
function primer(): HTMLElement {
  const terms: Array<[string, string, string, string]> = [
    ["Signature", "Signature", "preuve, vérifiable par tous, qu'une transaction ou un vote a été autorisé par le détenteur d'une clé.", "proof, checkable by anyone, that a transaction or a vote was authorized by the holder of a key."],
    ["Réseau principal (mainnet)", "Main network (mainnet)", "le réseau où circulent les vrais fonds ; une mesure n'y protège quelqu'un qu'une fois activée.", "the network where real funds move; a measure protects anyone there only once activated."],
    ["Réseau d'essai (testnet) ou prototype", "Test network (testnet) or prototype", "un réseau sans valeur réelle, pour essayer un changement avant de l'activer.", "a network without real value, to try a change before activating it."],
    ["Consensus", "Consensus", "la façon dont les validateurs s'accordent sur les blocs ; leurs votes sont eux aussi signés.", "how validators agree on blocks; their votes are signed too."],
  ];
  return h(
    "details",
    { class: "primer" },
    h("summary", null, tr("Pourquoi les signatures, et pourquoi le quantique ?", "Why signatures, and why quantum?")),
    h(
      "p",
      null,
      tr(
        "Une signature numérique permet au réseau de vérifier qu'une transaction a bien été autorisée. Un ordinateur quantique suffisamment puissant pourrait un jour permettre de falsifier certaines de ces signatures. Les réseaux préparent donc des signatures dites post-quantiques, plus volumineuses.",
        "A digital signature lets the network check that a transaction was really authorized. A powerful enough quantum computer could one day make it possible to forge some of these signatures. Networks are therefore preparing so-called post-quantum signatures, which are larger.",
      ),
    ),
    h("dl", { class: "lexicon" }, ...terms.flatMap(([fr, en, dfr, den]) => [h("dt", null, h("dfn", null, tr(fr, en))), h("dd", null, tr(dfr, den))])),
  );
}

const title = (x: { title: string; title_en: string }) => pick(x.title, x.title_en);
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const surveyOf = (state: ProtocolState) => `${tr("Relevé du", "Survey of")} ${formatDate(state.meta.retrieved)}`;

/** When a deadline falls, at the precision of its source: "le 31 mars
 * 2027", "fin mars 2027", "fin 2028". */
function deadlineWhen(date: string): string {
  const d = formatDate(date);
  return date.length === 10 ? tr(`le ${d}`, d) : tr(`fin ${d}`, `the end of ${d}`);
}

function eventDate(e: TimelineEvent): string {
  if (e.kind === "done") return formatDate(e.date);
  return tr(`d'ici ${deadlineWhen(e.date)}`, `by ${deadlineWhen(e.date)}`);
}

function eventLine(e: TimelineEvent): HTMLElement {
  return h(
    "li",
    { class: `event event--${e.kind}`, "data-chain": e.chain },
    h("time", { datetime: e.date }, eventDate(e)),
    h(
      "div",
      null,
      h(
        "p",
        { class: "event__chain" },
        chainName(e.chain),
        e.kind === "target" ? h("span", { class: "event__kind" }, tr(" · échéance annoncée", " · announced deadline")) : null,
        overdue(e, today()) ? h("strong", { class: "overdue" }, tr(" · échéance passée, activation à vérifier", " · deadline passed, activation to be checked")) : null,
      ),
      h("p", { class: "event__title" }, title(e)),
      h(
        "p",
        { class: "event__meta" },
        renderClaim(e.status, e.sources, e.retrieved),
        e.measures[0] === undefined ? null : h("a", { href: `#m-${e.measures[0]}`, class: "event__link" }, tr("voir la mesure", "see the measure")),
      ),
    ),
  );
}

const STEP_TEXT: Readonly<Record<Step["status"], string>> = dict({
  available: ["Mesures disponibles", "Measures available"],
  planned: ["Prévu", "Planned"],
  open: ["À arbitrer", "To be decided"],
});

/** "What comes next": the networks' commitments, then pqcost's own next
 * experiments, kept apart so that an announced date is never read as one of
 * the author's plans, nor the reverse. */
function nextSection(state: ProtocolState): HTMLElement {
  const now = today();
  const netCols = [tr("Qui", "Who"), tr("Étape annoncée", "Announced step"), tr("Échéance", "Deadline"), tr("Ce qu'il faudra constater", "What must be observed"), tr("Source", "Source")] as const;
  const netRows = timeline(state).targets.map((e) =>
    h(
      "tr",
      { "data-chain": e.chain },
      h("td", { "data-label": netCols[0] }, h("strong", null, actorName(e)), h("br"), h("span", { class: "chain" }, chainName(e.chain))),
      h("td", { "data-label": netCols[1] }, e.measures[0] === undefined ? title(e) : h("a", { href: `#m-${e.measures[0]}` }, title(e))),
      h(
        "td",
        { "data-label": netCols[2] },
        h("time", { datetime: e.date }, capital(eventDate(e))),
        overdue(e, now) ? h("p", { class: "overdue" }, tr("Échéance passée, activation à vérifier.", "Deadline passed, activation to be checked.")) : null,
      ),
      h("td", { "data-label": netCols[3] }, e.done_when === undefined ? "—" : pick(e.done_when, e.done_when_en)),
      h("td", { "data-label": netCols[4] }, renderClaim(e.status, e.sources, e.retrieved), " ", ...sourceLinks(e.sources)),
    ),
  );
  const ownCols = [tr("Question", "Question"), tr("Statut", "Status"), tr("Date", "Date"), tr("Où vérifier", "Where to check")] as const;
  const ownRows = state.steps.map((x) =>
    h(
      "tr",
      { id: `etape-${x.id}` },
      h("td", { "data-label": ownCols[0] }, pick(x.question, x.question_en)),
      h(
        "td",
        { "data-label": ownCols[1] },
        h("span", { class: `step step--${x.status}` }, STEP_TEXT[x.status]),
        h("br"),
        x.reviewed === undefined
          ? h("span", { class: "chip chip--dashed" }, tr("statut à confirmer par l'auteur", "status to be confirmed by the author"))
          : h("span", { class: "measure__meta" }, `${tr("relu par l'auteur le", "reviewed by the author on")} ${formatDate(x.reviewed)}`),
      ),
      // A published step is dated by its measurements, a planned one by its target.
      h(
        "td",
        { "data-label": ownCols[2] },
        x.date === undefined ? tr("date ouverte", "open date") : x.status === "available" ? `${tr("mesures du", "measured on")} ${formatDate(x.date)}` : formatDate(x.date),
      ),
      h("td", { "data-label": ownCols[3] }, ...sourceLinks(x.refs)),
    ),
  );
  const table = (cls: string, cols: readonly string[], rows: HTMLElement[]) =>
    h("div", { class: "table-wrap" }, h("table", { class: `elsewhere ${cls}` }, h("thead", null, h("tr", null, ...cols.map((t) => h("th", { scope: "col" }, t)))), h("tbody", null, ...rows)));
  return h(
    "section",
    { id: "suite", class: "band", "aria-labelledby": "suite-title" },
    tag(tr("Ce qui vient ensuite", "What comes next")),
    heading("suite-title", tr("Les prochaines étapes,", "The next steps,"), tr("et comment savoir qu'elles sont franchies.", "and how to tell they are reached.")),
    h("h3", { id: "suite-reseaux" }, tr("Engagements des réseaux", "Networks' commitments")),
    h(
      "p",
      { class: "intro" },
      tr(
        "Des dates que les projets se sont fixées. Elles restent des annonces tant que l'activation n'a pas été constatée sur le réseau principal ; une échéance dépassée est revue dans sa source avant de changer de statut.",
        "Dates the projects have set themselves. They remain announcements until the activation is observed on the main network; a passed deadline is checked again in its source before its status changes.",
      ),
    ),
    table("next", netCols, netRows),
    h("h3", { id: "suite-pqcost" }, tr("Nos prochaines expériences", "Our next experiments")),
    h(
      "p",
      { class: "intro" },
      tr(
        "Ce que ce projet de recherche mesure ou modélise ensuite. Ce sont les plans de l'auteur, pas des engagements des réseaux.",
        "What this research project measures or models next. These are the author's plans, not commitments of the networks.",
      ),
    ),
    table("steps", ownCols, ownRows),
  );
}

function recentSection(state: ProtocolState): HTMLElement | null {
  const items = recent(state, RECENT_DAYS);
  if (items.length === 0) return null;
  return h(
    "section",
    { id: "nouveau", class: "band", "aria-labelledby": "nouveau-title" },
    tag(tr("Depuis un mois", "Past month")),
    heading("nouveau-title", tr("Ce qui a bougé", "What moved"), tr(`dans les ${RECENT_DAYS} jours avant le relevé.`, `in the ${RECENT_DAYS} days before the survey.`)),
    h(
      "div",
      { class: "news" },
      ...items.map((e) =>
        h(
          "article",
          { class: "news__card" },
          h("p", { class: "news__head" }, h("span", null, chainName(e.chain)), h("time", { datetime: e.date }, formatDate(e.date))),
          h("h3", null, title(e)),
          h(
            "p",
            { class: "news__sources" },
            renderClaim(e.status, e.sources, e.retrieved),
            " ",
            ...e.sources.flatMap((s, i) => {
              const label = pick(s.label, s.label_en);
              return [i > 0 ? " · " : "", s.url === undefined ? label : externalLink(s.url, label)];
            }),
          ),
        ),
      ),
    ),
  );
}

/** The answer to "where does Solana stand?", read off the state: what is live
 * on mainnet (each with its sourced summary), what is built but not
 * activated, and the next announced deadline. Details follow in the matrix. */
function solanaAnswer(state: ProtocolState, replay: ReplayResult | null): HTMLElement {
  const solana = state.measures.filter((m) => m.chain === "solana" && !m.gap);
  const live = solana
    .filter((m) => m.level === "production" && m.surface !== "standards")
    .sort((a, b) => (b.since ?? "").localeCompare(a.since ?? ""));
  const built = [...new Set(solana.filter((m) => m.level === "implemented").map((m) => SURFACE_TEXT[m.surface].toLowerCase()))];
  const next = timeline(state).targets.find((e) => e.chain === "solana");
  const row = (label: string, ...body: Array<Node | string | null>) => [h("dt", null, label), h("dd", null, ...body)];
  return h(
    "dl",
    { class: "answer" },
    ...row(
      tr("Déjà actif sur le mainnet", "Already live on mainnet"),
      ...(live.length === 0
        ? [tr("Rien pour l'instant.", "Nothing yet.")]
        : live.flatMap((m) => [
            h("p", null, m.lead === undefined ? pick(m.summary, m.summary_en) : pick(m.lead, m.lead_en)),
            h(
              "p",
              { class: "answer__source" },
              h("a", { href: `#m-${m.id}` }, title(m)),
              m.since === undefined ? null : ` · ${tr("depuis le", "since")} ${formatDate(m.since)}`,
              " · ",
              renderClaim(m.status, m.sources, m.retrieved),
            ),
          ])),
    ),
    ...(built.length === 0
      ? []
      : row(
          tr("Implémenté, pas encore activé", "Implemented, not yet activated"),
          h("p", null, tr(`Dans les clients ou le cluster prototype d'Anza : ${built.join(", ")}.`, `In the clients or Anza's prototype cluster: ${built.join(", ")}.`)),
        )),
    ...(replay === null ? [] : row(tr("Avec des signatures post-quantiques", "With post-quantum signatures"), replayAnswer(replay))),
    ...(next === undefined
      ? []
      : row(
          tr("Prochaine échéance annoncée", "Next announced deadline"),
          h("p", null, tr(`${capital(eventDate(next))} : `, `${capital(eventDate(next))}: `), next.measures[0] === undefined ? title(next) : h("a", { href: `#m-${next.measures[0]}` }, title(next)), "."),
        )),
  );
}

function solanaSection(state: ProtocolState, replay: ReplayResult | null): HTMLElement {
  const m = matrix(state.measures, "solana");
  const table = h(
    "table",
    { class: "matrix" },
    h("thead", null, h("tr", null, h("th", { scope: "col" }, tr("Surface exposée", "Exposed surface")), ...LEVELS.map((l) => h("th", { scope: "col" }, LEVEL_TEXT[l])))),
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
            h("span", { class: `reach reach--${top ?? "none"}` }, top === null ? tr("rien de relevé", "nothing recorded") : `${tr("au plus : ", "at most: ")}${LEVEL_TEXT[top].toLowerCase()}`),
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
    tag(tr("Solana, en détail", "Solana, in detail")),
    heading("solana-title", tr("Un réseau en détail : Solana,", "One network in detail: Solana,"), tr("surface par surface.", "surface by surface.")),
    solanaAnswer(state, replay),
    h(
      "p",
      { class: "intro" },
      tr(
        "Dans le tableau, chaque ligne correspond à une partie exposée du réseau, l'une des quatre « surfaces » identifiées par Anza (qui développe le client principal de Solana). Les colonnes indiquent où en sont les travaux : en production, implémenté, proposé ou à l'étude. Chaque carte renvoie à ses sources.",
        "In the table, each row is an exposed part of the network, one of the four “surfaces” identified by Anza (which develops Solana's main client). The columns show how far the work has gone: in production, implemented, proposed or under research. Each card links to its sources.",
      ),
    ),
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
      { class: "timeline__now", "aria-label": `${tr("Date du relevé : ", "Survey date: ")}${formatDate(state.meta.retrieved)}` },
      h("span", null, surveyOf(state)),
    ),
    ...targets.map(eventLine),
  );
  const chains = timelineChains(state);
  const buttons = ["all", ...chains].map((c) =>
    h("button", { type: "button", class: "filter", "data-chain": c, "aria-pressed": c === "all" ? "true" : "false" }, c === "all" ? tr("Toutes", "All") : chainName(c)),
  );
  const filters = h("div", { class: "filters", role: "group", "aria-label": tr("Filtrer par chaîne", "Filter by chain") }, ...buttons);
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
    tag(tr("Chronologie", "Timeline")),
    heading("chronologie-title", tr("Des annonces aux échéances,", "From announcements to deadlines,"), tr("daté et sourcé.", "dated and sourced.")),
    h(
      "p",
      { class: "intro" },
      tr(
        "Au-dessus du trait : ce qui s'est produit. En dessous : les dates que les projets se sont fixées, qui restent des annonces tant qu'elles ne sont pas tenues.",
        "Above the line: what has happened. Below it: the dates the projects have set themselves, which remain announcements until they are met.",
      ),
    ),
    // One chain needs no filter.
    ...(chains.length > 1 ? [filters] : []),
    list,
  );
}

function costComparison(sc: Showcase): HTMLElement {
  const selector = h("select", { id: `cost-${sc.id}` },
    ...sc.highlight.map(path => h("option", { value: path }, fieldLabel(path, sc.variants[0]?.result))));
  if (sc.id === "tx-limits") selector.value = "/tx/legacy/margin_bytes";
  if (sc.highlight.includes("/v1/duration_s")) selector.value = "/v1/duration_s";
  const source = h("div", { class: "cost-source" });
  const hint = h("p", { class: "cost-hint" });
  const metric = h("p", { class: "cost-current" });
  const rows = sc.variants.map(v => {
    const bar = sizeBar();
    const value = h("strong", { class: "value" });
    const explanation = h("small", null);
    const row = h("li", null, h("span", null, pick(v.label, v.label_en)), bar.track,
      h("div", { class: "cost-result" }, value, explanation));
    return { row, value, bar, explanation };
  });
  const update = () => {
    const path = selector.value;
    metric.textContent = fieldLabel(path, sc.variants[0]?.result);
    const values = sc.variants.map(v => pointer(v.result, path));
    const traces = sc.variants.flatMap(v => traceFor(v.result, path) ?? []);
    source.replaceChildren(renderBadge(badgeModel(mergeTraces(traces))));
    // Compare total transaction lengths on one scale, including the packet
    // limit even when every transaction fits. Keep signed values in the labels.
    const packet = path.match(/^(.+)\/(fits|margin_bytes)$/)?.[1];
    const limit = packet ? Number(pointer(sc.variants[0]!.result, `${packet}/limit_bytes`)) : 0;
    const sizes = sc.variants.map(v => {
      const n = pointer(v.result, packet ? "/tx/total_bytes" : path);
      return typeof n === "number" || typeof n === "bigint" ? Number(n) : null;
    });
    const maximum = Math.max(limit, ...sizes.map(n => n ?? 0));
    const scale = packet ? maximum * 1.04 : maximum;
    hint.textContent = packet
      ? tr(`Le trait marque la limite de ${formatBytes(limit)}. La partie verte tient dans le paquet. Le rouge montre les octets en trop.`,
           `The line marks the ${formatBytes(limit)} limit. Green fits in the packet. Red shows the excess bytes.`)
      : maximum > 0 ? tr("La barre la plus longue correspond à la valeur maximale affichée.", "The longest bar represents the largest value shown.") : "";
    hint.hidden = !hint.textContent;
    rows.forEach(({ row, value, bar, explanation }, i) => {
      const shown = showField(path, values[i], "compact");
      const size = sizes[i];
      row.className = `tone--${shown.tone}`;
      value.textContent = shown.text;
      bar.update(size ?? null, scale, packet ? limit : undefined);
      explanation.textContent = "";
      if (!packet || size == null) return;
      const n = limit - size;
      if (path.endsWith("/margin_bytes")) {
        explanation.textContent = n < 0 ? tr("Limite dépassée", "Over the limit")
          : n > 0 ? tr("Place restante", "Space remaining") : tr("Limite atteinte", "Exactly at the limit");
      } else {
        const amount = formatBytes(Math.abs(n));
        explanation.textContent = n < 0
          ? tr(`Dépassement de ${amount}`, `${amount} over the limit`)
          : n > 0 ? tr(`${amount} disponibles`, `${amount} remaining`) : tr("Limite atteinte", "Exactly at the limit");
      }
    });
  };
  selector.addEventListener("change", update);
  update();
  return h("div", { class: "cost-chart" },
    h("div", { class: "cost-controls" },
      h("label", { for: selector.id }, tr("Comparer", "Compare")), selector, source),
    h("div", { "aria-live": "polite", "aria-atomic": "true" },
      metric, h("ul", { class: "cost-rows" }, ...rows.map(r => r.row)), hint));
}

function costTable(sc: Showcase): HTMLElement {
  const transpose = sc.kind === "migration";
  const label = (v: Showcase["variants"][number]) => pick(v.label, v.label_en);
  const fields = sc.highlight.map(p => fieldLabel(p, sc.variants[0]?.result));
  const variants = sc.variants.map(label);
  const columns = transpose ? variants : fields;
  const rows = transpose ? fields : variants;
  const corner = transpose ? tr("Indicateur", "Metric") : tr("Variante", "Variant");
  const head = h("tr", null, h("th", { scope: "col" }, corner),
    ...columns.map(text => h("th", { scope: "col" }, text)));
  const body = rows.map((text, i) => h("tr", null, h("th", { scope: "row" }, text),
    ...columns.map((column, j) => {
      const v = sc.variants[transpose ? j : i]!;
      const path = sc.highlight[transpose ? i : j]!;
      const shown = showField(path, pointer(v.result, path), "compact");
      const trace = traceFor(v.result, path);
      return h("td", { "data-label": column, class: `tone--${shown.tone}` },
        h("span", { class: "value" }, shown.text),
        trace === undefined ? null : renderBadge(badgeModel(trace)));
    })));
  return h("details", { class: "cost-details" },
    h("summary", null, tr("Tableau complet et sources", "Full table and sources")),
    h("table", { class: "figures", "aria-label": title(sc) }, h("thead", null, head), h("tbody", null, ...body)));
}

function showcaseBlock(sc: Showcase, state: ProtocolState): HTMLElement {
  const ins = inputs(sc);
  const measures = citing(state, sc.id);
  return h(
    "article",
    { class: "figure-block", id: `fig-${sc.id}` },
    h("h3", null, title(sc)),
    h("p", { class: "question" }, pick(sc.question, sc.question_en)),
    ins.length === 0 ? null : h("p", { class: "inputs" }, tr("Entrées d'illustration (saisies, ce ne sont pas des paramètres) : ", "Illustrative inputs (entered, not parameters): "), ins.join(" · "), "."),
    costComparison(sc),
    costTable(sc),

    h(
      "p",
      { class: "measure__figures" },
      tr("Mesures concernées : ", "Measures concerned: "),
      ...measures.flatMap((m, i) => [i > 0 ? " · " : "", h("a", { href: `#m-${m.id}` }, `${chainName(m.chain)} — ${title(m)}`)]),
    ),
  );
}

function figuresSection(state: ProtocolState): HTMLElement {
  const ids = [...SHOWCASE_ORDER, ...Object.keys(state.showcases).filter((id) => !SHOWCASE_ORDER.includes(id))];
  const shown = ids.map((id) => state.showcases[id]).filter((s): s is Showcase => s !== undefined);
  return h(
    "section",
    { id: "chiffres", class: "band", "aria-labelledby": "chiffres-title" },
    tag(tr("Chiffré par le modèle", "Quantified by the model")),
    heading("chiffres-title", tr("Ce que chaque évolution change,", "What each change costs,"), tr("en octets et en transactions.", "in bytes and transactions.")),
    h("p", { class: "intro" }, tr("Choisissez une question.", "Choose a question.")),
    h("ol", { class: "questions" }, ...shown.map((s) => h("li", null, h("a", { href: `#fig-${s.id}` }, pick(s.question, s.question_en))))),
    h(
      "p",
      { class: "intro" },
      tr(
        "Sélectionnez un indicateur pour comparer les variantes. Le badge résume les sources du calcul. Ouvrez le tableau complet pour les consulter valeur par valeur.",
        "Select a metric to compare variants. The badge summarizes the sources for the comparison. Open the full table for the sources behind each value.",
      ),
    ),
    ...shown.map((s) => showcaseBlock(s, state)),
  );
}

function elsewhereIntro(state: ProtocolState): string {
  const pending = elsewhere(state).filter((m) => m.status === "to_verify");
  if (pending.length === 0) return tr("Toutes les affirmations ont été relues dans leur source primaire.", "Every claim has been read in its primary source.");
  const plural = pending.length > 1 ? "s" : "";
  const list = pending.map((m) => `${chainName(m.chain)}, ${title(m)}`);
  return tr(
    `Relu dans les annonces et notes de version des projets, sauf ${pending.length} mesure${plural} encore « à vérifier » : ${list.join(" ; ")}.`,
    `Read in the projects' announcements and release notes, except ${pending.length} measure${plural} still “to verify”: ${list.join("; ")}.`,
  );
}

/** "One network, one row": the level reached on a four-step ladder, what
 * it is reached for, and the next announced step. */
function comparison(state: ProtocolState): HTMLElement {
  const steps = [...LEVELS].reverse();
  const cols = [tr("Réseau", "Network"), tr("Niveau atteint", "Level reached"), tr("Atteint pour", "Reached for"), tr("Prochaine étape annoncée", "Next announced step")] as const;
  const rows = chainRows(state).map((r) => {
    const ladder = h(
      "ol",
      { class: "ladder", "aria-label": `${tr("Niveau atteint", "Level reached")} : ${LEVEL_TEXT[r.top]}` },
      ...steps.map((l) => h("li", { class: steps.indexOf(l) <= steps.indexOf(r.top) ? `ladder__step ladder__step--on ladder__step--${r.top}` : "ladder__step", "aria-hidden": "true" }, LEVEL_TEXT[l])),
    );
    return h(
      "tr",
      { "data-chain": r.chain },
      h("th", { scope: "row" }, chainName(r.chain)),
      h("td", { "data-label": cols[1] }, ladder, h("span", { class: "ladder__text" }, LEVEL_TEXT[r.top])),
      // The measures themselves, not just their surface: a larger transaction
      // in production prepares for new signatures, it protects nothing.
      h(
        "td",
        { "data-label": cols[2] },
        h(
          "ul",
          { class: "compare__reached" },
          ...r.reached.map((m) => h("li", null, h("a", { href: `#m-${m.id}` }, title(m)), " ", h("span", { class: "chain" }, SURFACE_TEXT[m.surface].toLowerCase()), " ", renderClaim(m.status, m.sources, m.retrieved))),
        ),
      ),
      h("td", { "data-label": cols[3] }, ...(r.next === undefined ? [h("span", { class: "none" }, tr("aucune échéance annoncée", "no deadline announced"))] : nextCell(r.next))),
    );
  });
  return h(
    "div",
    { class: "table-wrap" },
    h("table", { class: "compare" }, h("thead", null, h("tr", null, ...cols.map((t) => h("th", { scope: "col" }, t)))), h("tbody", null, ...rows)),
  );
}

function nextCell(e: TimelineEvent): Array<Node | string> {
  return [
    h("strong", null, capital(eventDate(e))),
    tr(" : ", ": "),
    title(e),
    ...(overdue(e, today()) ? [h("span", { class: "overdue" }, tr(" (échéance passée, activation à vérifier)", " (deadline passed, activation to be checked)"))] : []),
    " ",
    renderClaim(e.status, e.sources, e.retrieved),
  ];
}

function elsewhereSection(state: ProtocolState): HTMLElement | null {
  if (elsewhere(state).length === 0) return null;
  // Each row starts with what it concerns and how far it went, then the
  // measure itself; the status stays visible in the compact layout.
  const cols = [tr("Acteur", "Actor"), tr("Usage concerné", "What it concerns"), tr("Niveau atteint", "Level reached"), tr("Mesure", "Measure"), tr("Depuis", "Since"), tr("Statut", "Status")] as const;
  const rows = elsewhere(state).map((m) =>
    h(
      "tr",
      { id: `m-${m.id}` },
      h("td", { "data-label": cols[0] }, h("span", { class: "chain" }, chainName(m.chain))),
      h("td", { "data-label": cols[1] }, SURFACE_TEXT[m.surface]),
      h("td", { "data-label": cols[2] }, h("span", { class: `level level--${m.level}` }, LEVEL_TEXT[m.level])),
      h("td", { "data-label": cols[3] }, h("strong", null, title(m)), h("br"), h("span", { class: "measure__summary" }, pick(m.summary, m.summary_en))),
      h("td", { "data-label": cols[4] }, m.since === undefined ? "—" : formatDate(m.since)),
      h("td", { "data-label": cols[5] }, renderClaim(m.status, m.sources, m.retrieved)),
    ),
  );
  return h(
    "section",
    { id: "ailleurs", class: "band", "aria-labelledby": "ailleurs-title" },
    tag(tr("Normes et autres chaînes", "Standards and other chains")),
    heading("ailleurs-title", tr("Comparer les réseaux,", "Compare the networks,"), tr("et ce qu'en disent les normes.", "and what the standards say.")),
    h(
      "p",
      { class: "intro" },
      tr(
        "Une ligne par réseau, quatre paliers : recherche (l'équipe annonce y travailler), proposé (un texte public), implémenté (dans un prototype ou sur un réseau d'essai), en production (sur le réseau principal). Un réseau est « en production » dès qu'une mesure l'est, même pour un seul usage : la colonne suivante dit lequel. Comptes protégés ne veut pas dire consensus protégé.",
        "One row per network, four steps: research (the team says it works on it), proposed (a public text), implemented (in a prototype or on a test network), in production (on the main network). A network is “in production” as soon as one measure is, even for a single use: the next column says which. Protected accounts do not mean protected consensus.",
      ),
    ),
    comparison(state),
    h("h3", { id: "ailleurs-detail" }, tr("Le détail, mesure par mesure", "The detail, measure by measure")),
    h("p", { class: "intro" }, elsewhereIntro(state)),
    h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "elsewhere" },
        h("thead", null, h("tr", null, ...cols.map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, ...rows),
      ),
    ),
  );
}

function legend(): HTMLElement {
  const items = (Object.keys(PROVENANCE_HELP) as Provenance[]).map((p) =>
    h("li", null, h("span", { class: `chip badge--${p}` }, PROVENANCE_LABEL[p]), ` ${PROVENANCE_HELP[p]}`),
  );
  return h(
    "section",
    { id: "methode", class: "band", "aria-labelledby": "methode-title" },
    tag(tr("Méthode", "Method")),
    heading("methode-title", tr("Lire les badges,", "Reading the badges,"), tr("et ce qu'ils garantissent.", "and what they guarantee.")),
    h(
      "ul",
      { class: "legend" },
      ...items,
      h("li", null, h("span", { class: "chip badge--input" }, PROVENANCE_LABEL.input), tr(" valeur saisie, sans paramètre", " input value, no parameter")),
      h("li", null, h("span", { class: "chip chip--dashed" }, `· ${CLAIM_TEXT.to_verify}`), tr(" au moins un paramètre n'a pas encore été confirmé dans sa source primaire", " at least one parameter is not yet confirmed in its primary source")),
      h(
        "li",
        null,
        h("span", { class: "chip badge--claim-read" }, CLAIM_TEXT.read),
        " / ",
        h("span", { class: "chip chip--dashed badge--claim-to_verify" }, CLAIM_TEXT.to_verify),
        tr(" affirmation relue dans la source primaire, ou connue par une source secondaire", " claim read in the primary source, or known from a secondary source"),
      ),
    ),
    h(
      "p",
      { class: "intro" },
      tr(
        "Un chiffre affiché porte la provenance la plus faible des paramètres dont il dépend. Aucun chiffre n'est écrit dans l'interface : tout vient du modèle.",
        "A displayed figure carries the weakest provenance of the parameters it depends on. No figure is written in the interface: everything comes from the model.",
      ),
    ),
  );
}

const pct = (permyriad: number) => `${formatDecimal(percent(permyriad), 1)}${tr(" %", "%")}`;

function findVariant(r: ReplayResult, scheme: string, pk: "carried" | "registered") {
  return r.variants.find((v) => v.signature.length === 1 && v.signature[0]?.scheme === scheme && v.signature[0]?.pk === pk);
}

/** One sentence for the Solana answer, read off the replay. */
function replayAnswer(r: ReplayResult): Node {
  const falcon = findVariant(r, "falcon-512", "registered");
  const mldsa = findVariant(r, "ml-dsa-44", "registered");
  const n = formatInt(r.transactions);
  return h(
    "p",
    null,
    falcon === undefined || mldsa === undefined
      ? tr(`Rejeu de ${n} transactions réelles : voir le détail.`, `Replay of ${n} real transactions: see the detail.`)
      : tr(
          `Sur ${n} transactions réelles du réseau principal, avec Falcon-512 et une clé enregistrée, ${pct(falcon.all.over_legacy_permyriad)} dépasseraient 1 232 octets et devraient passer au format v1, et ${pct(falcon.all.over_v1_permyriad)} ne tiendraient dans aucun format. Avec ML-DSA-44 : ${pct(mldsa.all.over_legacy_permyriad)} et ${pct(mldsa.all.over_v1_permyriad)}. `,
          `Out of ${n} real mainnet transactions, with Falcon-512 and a registered key, ${pct(falcon.all.over_legacy_permyriad)} would exceed 1,232 bytes and need the v1 format, and ${pct(falcon.all.over_v1_permyriad)} would fit in no format. With ML-DSA-44: ${pct(mldsa.all.over_legacy_permyriad)} and ${pct(mldsa.all.over_v1_permyriad)}. `,
        ),
    h("a", { href: "#reel" }, tr("Le détail du rejeu", "The replay in detail")),
    " ",
    renderBadge(badgeModel(replayTrace(r))),
  );
}

/** Signature counts: the common ones one by one, the long tail (each under
 * 1 % of the sample) as a single range. */
function signatureShares(r: ReplayResult): string {
  const common = r.by_signatures.filter((v) => v.permyriad >= 100);
  const tail = r.by_signatures.filter((v) => v.permyriad < 100);
  const parts = common.map((v) => `${v.value} ${tr("pour", "for")} ${pct(v.permyriad)}`);
  const first = tail[0];
  const last = tail[tail.length - 1];
  if (first !== undefined && last !== undefined) {
    // Sum of the core's rounded shares: display only, within 0.1 point.
    const rest = tail.reduce((n, v) => n + v.permyriad, 0);
    const range = first === last ? `${first.value}` : tr(`de ${first.value} à ${last.value}`, `${first.value} to ${last.value}`);
    parts.push(`${range} ${tr("pour", "for")} ${pct(rest)}`);
  }
  return parts.join(", ");
}

/** Compare the same limit across all variants. Counts and rounded shares
 * both come from the core, including for the non-vote subset. */
function replayChart(r: ReplayResult): HTMLElement {
  const v1 = h("input", { type: "radio", name: "replay-limit", value: "v1", checked: "" });
  const legacy = h("input", { type: "radio", name: "replay-limit", value: "legacy" });
  const hasVotes = r.by_category.some(c => c.value === "vote" && c.transactions > 0);
  const exclude = h("input", { type: "checkbox" });
  const controls = h("div", { class: "overflow-chart__controls" },
    h("div", { class: "overflow-chart__limits", role: "group", "aria-label": tr("Limite de taille", "Size limit") },
      h("label", null, v1, h("span", null, tr("v1 · 4 096 o", "v1 · 4,096 B"))),
      h("label", null, legacy, h("span", null, tr("Legacy / v0 · 1 232 o", "Legacy / v0 · 1,232 B")))),
    hasVotes && h("label", { class: "overflow-chart__votes" }, exclude, tr("Exclure les votes", "Exclude votes")));
  const description = h("p", { class: "overflow-chart__description" });
  const rows = r.variants.map((variant) => {
    const fill = h("span", { class: "overflow-chart__fill" });
    const verdict = h("span", { class: "overflow-verdict" });
    const share = h("strong", null);
    const count = h("small", null);
    const row = h("li", null,
      h("span", { class: "overflow-chart__label" }, variantLabel(variant.signature)),
      h("div", { class: "overflow-chart__track" }, fill, verdict),
      share, count);
    return { row, variant, fill, verdict, share, count };
  });
  const update = () => {
    const subset = exclude.checked ? "without_votes" : "all";
    const total = formatInt(r.variants[0]?.[subset].transactions ?? 0);
    description.textContent = v1.checked
      ? tr(`Sur ${total} transactions, quelle part dépasserait même la limite du format v1 ?`,
           `Of ${total} transactions, what share would exceed even the v1 limit?`)
      : tr(`Sur ${total} transactions, quelle part serait trop grande pour les formats legacy et v0 ?`,
           `Of ${total} transactions, what share would be too large for legacy and v0?`);
    for (const { variant, fill, verdict, share, count } of rows) {
      const sample = variant[subset];
      const exceeded = v1.checked ? sample.over_v1 : sample.over_legacy;
      const rate = v1.checked ? sample.over_v1_permyriad : sample.over_legacy_permyriad;
      fill.style.transform = `scaleX(${sample.transactions ? exceeded / sample.transactions : 0})`;
      // Rounding can display 100% even when a few transactions still fit.
      const allOver = sample.transactions > 0 && exceeded === sample.transactions;
      verdict.textContent = allOver
        ? tr("Limite dépassée", "All exceed the limit")
        : "";
      share.textContent = !sample.transactions ? "—" : !allOver && rate >= 9995 ? `< ${pct(10000)}` : pct(rate);
      count.textContent = tr(`${formatInt(exceeded)} tx`, `${formatInt(exceeded)} txs`);
    }
  };
  controls.addEventListener("change", update);
  update();
  return h("figure", { class: "overflow-chart" },
    h("figcaption", null, tr("Transactions trop grandes", "Oversized transactions"), " ", renderBadge(badgeModel(replayTrace(r)))),
    controls,
    h("div", { "aria-live": "polite", "aria-atomic": "true" },
      description, h("ol", null, ...rows.map(({ row }) => row))),
    h("p", { class: "overflow-chart__note" },
      tr("Plus la barre est longue, plus il y a de transactions trop grandes. À 100 %, aucune ne tient dans le format choisi. Une clé enregistrée est stockée une fois sur le compte. Une clé portée est ajoutée à chaque transaction.",
         "Longer bars mean more oversized transactions. At 100%, none fit the selected format. A registered key is stored once on the account. A carried key travels with every transaction.")));
}

/** RQ2: real transactions replayed with post-quantum signatures. */
function replaySection(r: ReplayResult): HTMLElement {
  const badge = () => renderBadge(badgeModel(replayTrace(r)));
  const cols = [
    tr("Signature de chaque signataire", "Signature of each signer"),
    tr("Au-delà de 1 232 o", "Above 1,232 B"),
    tr("Au-delà de 4 096 o", "Above 4,096 B"),
    tr("Taille médiane", "Median size"),
    tr("99e centile", "99th percentile"),
  ] as const;
  const rows = r.variants.map((v) =>
    h(
      "tr",
      null,
      h("th", { scope: "row" }, variantLabel(v.signature)),
      h("td", { "data-label": cols[1] }, pct(v.all.over_legacy_permyriad), " ", badge()),
      h("td", { "data-label": cols[2] }, pct(v.all.over_v1_permyriad), " ", badge()),
      h("td", { "data-label": cols[3] }, formatBytes(v.quantiles_bytes[50] ?? 0), " ", badge()),
      h("td", { "data-label": cols[4] }, formatBytes(v.quantiles_bytes[99] ?? 0), " ", badge()),
    ),
  );
  const m = r.meta;
  const VERSION_TEXT: Record<string, string> = { legacy: "legacy", v0: "v0", v1: "v1" };
  const votes = r.by_category.find((c) => c.value === "vote");
  const transfers = r.by_category.find((c) => c.value === "transfer")?.permyriad ?? 0;
  return h(
    "section",
    { id: "reel", class: "band", "aria-labelledby": "reel-title" },
    tag(tr("Données réelles", "Real data")),
    heading("reel-title", tr("Avec les transactions d'aujourd'hui,", "With today's transactions,"), tr("combien ne tiendraient plus ?", "how many would no longer fit?")),
    h(
      "p",
      { class: "intro" },
      tr(
        `Nous avons repris ${formatInt(r.transactions)} transactions réelles du réseau Solana et simulé le remplacement des signatures Ed25519. Comparez les cinq scénarios à taille de message inchangée.`,
        `We replayed ${formatInt(r.transactions)} real Solana transactions, simulating a switch from Ed25519 signatures. Compare five scenarios with the message size held constant.`,
      ),
    ),
    replayChart(r),
    h("p", { class: "replay-caveat" },
      tr("Au-delà de 1 232 octets, seul le format v1 reste possible, jusqu’à 4 096 octets. Les dépassements de cette seconde limite sont des minimums. Passer de v0 à v1 peut encore augmenter la taille, car les adresses doivent être écrites en entier.",
         "Above 1,232 bytes, only v1 can fit the transaction, up to 4,096 bytes. The share exceeding this second limit is a lower bound. Moving from v0 to v1 can add bytes because addresses must be written out in full.")),
    h("details", { class: "replay-details" },
      h("summary", null, tr("Tableau complet et méthode", "Full table and method"), votes?.transactions ? tr(" · votes inclus", " · votes included") : null),
      h("p", null, tr(
        `Échantillon de ${formatInt(m.blocks_read)} blocs de l’epoch ${m.epoch} du réseau principal, relevés le ${formatDate(m.collected)}. La médiane partage les transactions en deux groupes de taille égale. Le 99e centile indique la taille que 99 % des transactions ne dépassent pas.`,
        `Sample of ${formatInt(m.blocks_read)} mainnet blocks from epoch ${m.epoch}, collected on ${formatDate(m.collected)}. The median is the middle transaction size. The 99th percentile is the size at or below which 99% of transactions fall.`)),
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "figures replay" },
          h("thead", null, h("tr", null, ...cols.map((t) => h("th", { scope: "col" }, t)))),
          h("tbody", null, ...rows),
        ),
      ),
      h(
        "ul",
        { class: "replay__facts" },
        h("li", null, tr("Formats observés : ", "Formats seen: "), r.by_version.map((v) => `${VERSION_TEXT[v.value] ?? v.value} ${pct(v.permyriad)}`).join(", "), ". ", badge()),
        h("li", null, tr("Signatures par transaction : ", "Signatures per transaction: "), signatureShares(r), ". ", badge()),
        h(
          "li",
          null,
          votes === undefined
            ? tr("Aucune transaction de vote dans l'échantillon.", "No vote transaction in the sample.")
            : tr(`Transactions de vote : ${pct(votes.permyriad)}.`, `Vote transactions: ${pct(votes.permyriad)}.`),
          tr(` Transferts simples : ${pct(transfers)}. `, ` Simple transfers: ${pct(transfers)}. `),
          badge(),
        ),
        h(
          "li",
          null,
          tr(
            `Méthode : ${formatInt(m.blocks_requested)} slots répartis régulièrement sur l'epoch ; un slot sans bloc est remplacé par l'un des suivants`,
            `Method: ${formatInt(m.blocks_requested)} slots evenly spread over the epoch; a slot without a block is replaced by one of the next ones`,
          ),
          tr(`. RPC public en lecture seule (${m.rpc}), collecteur au commit ${m.collector_commit.slice(0, 7)}.`, `. Read-only public RPC (${m.rpc}), collector at commit ${m.collector_commit.slice(0, 7)}.`),
        ),
      ),
    ),
  );
}

export function renderHome(app: HTMLElement, state: ProtocolState, replay: ReplayResult | null = null): void {
  const news = recentSection(state);
  const others = elsewhereSection(state);
  // The answer first, then what comes next, the networks compared and Solana
  // in detail; the news, the replay, the timeline and the figures follow,
  // each reachable from the contents.
  app.replaceChildren(
    hero(state),
    nextSection(state),
    ...(others === null ? [] : [others]),
    solanaSection(state, replay),
    ...(news === null ? [] : [news]),
    ...(replay === null ? [] : [replaySection(replay)]),
    timelineSection(state),
    figuresSection(state),
    legend(),
  );
}
