// Page « Validation » (FR-31): the model's values next to those measured by
// pqbench, parameter by parameter. Gaps come from pqcost-core
// (`validation`); they are shown, never corrected (CLAUDE.md §2.7).

import { h, externalLink } from "../dom";
import { formatBytes, formatDate, formatDeviation, formatFactor, formatInt, formatNs } from "../format";
import { tr } from "../i18n";
import { repoFile, withValues } from "../measured-model";
import { PROVENANCE_LABEL, paramBadgeModel, renderBadge, badgeModel } from "../provenance";
import type { AggRow, AggValidation, Gap, SizeBasis, Validation } from "../types";

type Labels = Readonly<Record<string, string>>;

// Label, status and source of a measured value come from the core.
const measuredBadge = (g: Gap) => renderBadge(paramBadgeModel(g.measured_param));

function modelCell(g: Gap, show: (v: NonNullable<Gap["model"]>) => string): Array<Node | string> {
  if (g.model === null) return [tr("aucune valeur publiée", "no published value")];
  return [show(g.model), " ", renderBadge(badgeModel(g.trace))];
}

function gapCell(g: Gap): string {
  // No published value: nothing to compare, which is not a zero gap.
  if (g.model === null) return tr("sans comparaison", "no comparison");
  if (g.deviation_permille === undefined || g.ratio_permille === undefined) return "—";
  if (Number(g.deviation_permille) === 0) return tr("identique", "identical");
  // Beyond ±50 %, a factor reads better than a percentage.
  return Math.abs(Number(g.deviation_permille)) < 500 ? formatDeviation(g.deviation_permille) : formatFactor(g.ratio_permille);
}

/** What a table teaches and where it stops, said before the table. */
function lesson(teaches: [string, string], limit: [string, string]): HTMLElement {
  return h(
    "div",
    { class: "lesson" },
    h("p", null, h("strong", null, tr("Ce que montre ce tableau. ", "What this table shows. ")), tr(...teaches)),
    h("p", null, h("strong", null, tr("Limite. ", "Limit. ")), tr(...limit)),
  );
}

function table(caption: string, cols: readonly string[], rows: HTMLElement[]): HTMLElement {
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      { class: "figures validation" },
      h("caption", null, caption),
      h("thead", null, h("tr", null, ...cols.map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", null, ...rows),
    ),
  );
}

function timesTable(v: Validation, label: (id: string) => string): HTMLElement {
  const cols = [tr("Schéma", "Scheme"), tr("Modèle (publications et hypothèses)", "Model (publications and assumptions)"), tr("Mesuré (médiane, IC 95 %)", "Measured (median, 95% CI)"), tr("Écart", "Gap")] as const;
  const rows = v.gaps
    .filter((g) => g.quantity === "verify_ns")
    .map((g) =>
      h(
        "tr",
        null,
        h("th", { scope: "row" }, label(g.scheme)),
        h("td", { "data-label": cols[1] }, ...modelCell(g, formatNs)),
        h(
          "td",
          { "data-label": cols[2] },
          formatNs(g.measured),
          g.measured_ci95 === undefined ? null : h("span", { class: "ci" }, ` [${formatNs(g.measured_ci95[0])} ; ${formatNs(g.measured_ci95[1])}]`),
          " ",
          measuredBadge(g),
        ),
        h("td", { "data-label": cols[3] }, gapCell(g)),
      ),
    );
  return h(
    "div",
    null,
    lesson(
      [
        "Le temps que le modèle suppose pour vérifier une signature, face au temps mesuré par notre banc, schéma par schéma.",
        "The time the model assumes to verify one signature, against the time measured by our bench, scheme by scheme.",
      ],
      [
        "Une seule machine (ARM), où plusieurs bibliothèques n'ont pas d'instructions vectorielles ; le temps mesuré inclut le décodage de la clé publique.",
        "A single machine (ARM), where several libraries have no vector instructions; the measured time includes decoding the public key.",
      ],
    ),
    table(tr("Temps d'une vérification de signature", "Time of one signature verification"), cols, rows),
    h(
      "p",
      { class: "field__help" },
      tr(
        "Temps du modèle = temps d'Ed25519 supposé (première ligne) × rapport publié. Son écart mêle donc l'erreur de l'hypothèse et celle du rapport ; le tableau suivant isole le rapport.",
        "Model time = assumed Ed25519 time (first row) × published ratio. Its gap therefore mixes the error of the assumption and that of the ratio; the next table isolates the ratio.",
      ),
    ),
  );
}

function ratioTable(v: Validation, label: (id: string) => string): HTMLElement | null {
  const gaps = v.gaps.filter((g) => g.quantity === "verify_ratio");
  if (gaps.length === 0) return null;
  const cols = [tr("Schéma", "Scheme"), tr("Publié", "Published"), tr("Mesuré", "Measured"), tr("Mesuré / publié", "Measured / published")] as const;
  const rows = gaps.map((g) =>
    h(
      "tr",
      null,
      h("th", { scope: "row" }, label(g.scheme)),
      h("td", { "data-label": cols[1] }, ...modelCell(g, formatFactor)),
      h("td", { "data-label": cols[2] }, formatFactor(g.measured), " ", measuredBadge(g)),
      h("td", { "data-label": cols[3] }, g.ratio_permille === undefined ? "—" : formatFactor(g.ratio_permille)),
    ),
  );
  return h(
    "div",
    null,
    lesson(
      ["Le rapport publié entre chaque schéma et Ed25519, que le modèle utilise, face au même rapport mesuré.", "The published ratio between each scheme and Ed25519, which the model uses, against the same ratio measured."],
      ["La source publiée ne dit ni le matériel ni la bibliothèque : on ne peut pas refaire sa mesure.", "The published source states neither the hardware nor the library: its measurement cannot be redone."],
    ),
    table(tr("Vérification rapportée à Ed25519", "Verification relative to Ed25519"), cols, rows),
  );
}

function sizesTable(v: Validation, label: (id: string) => string): HTMLElement {
  const cols = [
    tr("Schéma", "Scheme"),
    tr("Signature : norme", "Signature: standard"),
    tr("Signature produite", "Signature produced"),
    tr("Clé publique : norme", "Public key: standard"),
    tr("Clé publique produite", "Public key produced"),
    tr("Écart", "Gap"),
  ] as const;
  const bytes = v.gaps.filter((g) => g.unit === "bytes");
  const schemes = [...new Set(bytes.map((g) => g.scheme))];
  const rows = schemes.flatMap((id) => {
    const sig = bytes.find((g) => g.scheme === id && g.quantity === "sig_bytes");
    const pk = bytes.find((g) => g.scheme === id && g.quantity === "pk_bytes");
    if (sig === undefined || pk === undefined) return [];
    const gap = gapCell(sig) === gapCell(pk) ? gapCell(sig) : `${gapCell(sig)} / ${gapCell(pk)}`;
    return [
      h(
        "tr",
        null,
        h("th", { scope: "row" }, label(id)),
        h("td", { "data-label": cols[1] }, ...modelCell(sig, formatBytes)),
        h("td", { "data-label": cols[2] }, formatBytes(sig.measured), " ", measuredBadge(sig)),
        h("td", { "data-label": cols[3] }, ...modelCell(pk, formatBytes)),
        h("td", { "data-label": cols[4] }, formatBytes(pk.measured), " ", measuredBadge(pk)),
        h("td", { "data-label": cols[5] }, gap),
      ),
    ];
  });
  return h(
    "div",
    null,
    lesson(
      ["Les tailles fixées par les normes, face aux octets que produisent réellement les bibliothèques.", "The sizes set by the standards, against the bytes the libraries really produce."],
      ["Une taille conforme ne dit rien du temps de calcul ni de la sécurité de l'implémentation.", "A conforming size says nothing about the computing time or the security of the implementation."],
    ),
    table(tr("Tailles : la norme et ce que produit la bibliothèque (FR-22)", "Sizes: the standard and what the library produces (FR-22)"), cols, rows),
  );
}

function runFacts(v: Validation): HTMLElement {
  const e = v.env;
  const commit = e.bench_commit.replace(/-dirty$/, "");
  return h(
    "ul",
    { class: "replay__facts" },
    h("li", null, tr("Machine : ", "Machine: "), `${e.cpu}, ${e.os}${e.arch === undefined ? "" : ` (${e.arch})`}.`),
    h("li", null, tr("Compilateur : ", "Compiler: "), e.rustc, e.bench_profile === undefined ? "" : `, ${e.bench_profile}`, "."),
    h(
      "li",
      null,
      tr(`Run du ${formatDate(e.date)}, commit du banc `, `Run of ${formatDate(e.date)}, bench commit `),
      externalLink(`https://github.com/noegng/quantum-atlas/commit/${commit}`, commit.slice(0, 7)),
      e.bench_commit.endsWith("-dirty") ? tr(" (arbre modifié : à vérifier)", " (modified tree: to verify)") : "",
      ".",
    ),
    h("li", null, tr("Bibliothèques : ", "Libraries: "), [...new Set(v.runs.map((r) => r.library))].sort().join(", "), "."),
    h(
      "li",
      null,
      tr("Jeux de paramètres mesurés (tels que le banc les décrit, en anglais) : ", "Parameter sets measured (as the bench describes them): "),
      v.runs.map((r) => r.parameter_set ?? r.scheme).join(" ; "),
      ".",
    ),
    h(
      "li",
      null,
      tr("Fichiers de mesure : ", "Measurement files: "),
      ...v.runs.flatMap((r, i) => [i === 0 ? "" : ", ", externalLink(repoFile(r.source), r.scheme)]),
      ".",
    ),
  );
}

// Names of the measured aggregation constructions, in the plan's order.
const AGG_NAMES: Readonly<Record<string, readonly [string, string]>> = {
  "leanvm-xmss": ["leanXMSS agrégé par leanVM (preuve, fonctions de hachage)", "leanXMSS aggregated by leanVM (proof, hash functions)"],
  lemur: ["Lemur (multi-signature lattice synchronisée)", "Lemur (synchronized lattice multi-signature)"],
  "falcon-labrador": ["Falcon-512 agrégé par LaBRADOR (preuve lattice)", "Falcon-512 aggregated by LaBRADOR (lattice proof)"],
};

// What each table needs to be read right (verifier, palier 5): the limits of
// the measurement and of the model's figure. The bench's own notes, in
// English, stay in the JSON files.
const AGG_CONTEXT: Readonly<Record<string, readonly [string, string]>> = {
  "leanvm-xmss": [
    "Le point publié du modèle vient d'une version antérieure de leanVM (commit 44635ca) et du régime prouvé au taux 1/2 : le taux 1/4 n'a pas de valeur dans le modèle. L'écart mêle donc l'évolution du code et la machine. Clés élaguées comme celles du banc de leanVM ; paramètres leanXMSS non définitifs.",
    "The model's published point comes from an earlier leanVM version (commit 44635ca) and the proven regime at rate 1/2: rate 1/4 has no value in the model. The gap therefore mixes code changes and the machine. Keys pruned as in leanVM's own benchmark; leanXMSS parameters not final.",
  ],
  lemur: [
    "Deux signataires distincts, recopiés jusqu'à n, comme dans le banc des auteurs : une clé prend plusieurs minutes à générer. Le seul jeu de paramètres implémenté est prévu pour 1 024 signataires ; les mesures à 8 192 et 10 000 sortent de ce profil. Le point publié du modèle (2^20 signataires) vient d'un autre jeu de paramètres : il ne sert que de borne.",
    "Two distinct signers, replicated up to n, as in the authors' benchmark: a key takes minutes to generate. The only implemented parameter set is sized for 1,024 signers; the runs at 8,192 and 10,000 are outside that profile. The model's published point (2^20 signers) comes from another parameter set: it is only a bound.",
  ],
  "falcon-labrador": [
    "Implémentation tierce, non auditée, dont la vérification n'est pas succincte (elle croît avec n). La mémoire limite n à une centaine ; à n = 100, l'implémentation avorte parfois, selon les clés tirées au hasard (détail dans le journal). Le modèle n'a pas de valeur pour cette construction.",
    "Third-party implementation, not audited, whose verification is not succinct (it grows with n). Memory limits n to about a hundred; at n = 100 the implementation sometimes aborts, depending on the randomly drawn keys (details in the journal). The model has no value for this construction.",
  ],
};

const aggName = (id: string): string => {
  const n = AGG_NAMES[id];
  return n === undefined ? id : tr(n[0], n[1]);
};

function basisText(b: SizeBasis): string {
  switch (b) {
    case "published_point":
      return tr("point publié", "published point");
    case "interpolated":
      return tr("interpolé entre deux points publiés", "interpolated between two published points");
    case "upper_bound":
      return tr("borne : plus petit point publié", "bound: smallest published point");
    case "beyond_published_range":
      return tr("au-delà des points publiés", "beyond the published points");
    case "formula":
      return tr("formule", "formula");
  }
}

const paramCell = (p: AggRow["aggregate_bytes"], show: (v: AggRow["aggregate_bytes"]["value"]) => string): Array<Node | string> => [
  show(p.value),
  " ",
  renderBadge(paramBadgeModel(p)),
];

function aggModelCell(r: AggRow): Array<Node | string> {
  const m = r.model;
  if (m === undefined) return [tr("pas de valeur dans le modèle", "no value in the model")];
  // One format for every row: the deviation, in per cent.
  const gap = m.deviation_permille === undefined ? "" : ` ; ${tr("mesuré", "measured")} ${formatDeviation(m.deviation_permille)}`;
  return [formatBytes(m.bytes, "compact"), " ", renderBadge(badgeModel(m.trace)), h("span", { class: "ci" }, ` (${basisText(m.basis)}${gap})`)];
}

function signersCell(r: AggRow): string {
  const n = formatInt(r.n);
  const rate = r.log_inv_rate === undefined ? "" : tr(`, taux 1/${2 ** Number(r.log_inv_rate)}`, `, rate 1/${2 ** Number(r.log_inv_rate)}`);
  const distinct = Number(r.distinct_signers) === Number(r.n) ? "" : tr(` (${formatInt(r.distinct_signers)} distincts)`, ` (${formatInt(r.distinct_signers)} distinct)`);
  const low = r.low_memory ? tr(", mode mémoire réduite", ", low-memory mode") : "";
  return `${n}${distinct}${rate}${low}`;
}

function aggregationComparison(construction: string, rows: AggRow[]): HTMLElement | null {
  const rates = construction === "leanvm-xmss";
  const sorted = [...rows].sort((a, b) => Number(a.n) - Number(b.n));
  const pairs = sorted.flatMap(left => sorted
    .filter(right => rates
      ? Number(left.log_inv_rate) === 1 && Number(right.log_inv_rate) === 2 && left.n === right.n &&
        left.low_memory === right.low_memory && left.distinct_signers === right.distinct_signers
      : Number(left.n) < Number(right.n) && left.log_inv_rate === right.log_inv_rate)
    .map(right => ({ left, right })));
  if (!pairs.length) return null;

  const picker = h("select", { id: rates ? "signatures" : `signatures-${construction}` },
    ...pairs.map(({ left, right }) => h("option", { value: rates ? String(left.n) : `${left.n}-${right.n}` },
      rates ? formatInt(left.n) : `${formatInt(left.n)} → ${formatInt(right.n)}`)));
  if (rates) picker.selectedIndex = Math.floor(pairs.length / 2);
  const output = h("div", { "aria-live": "polite" });
  const metrics = [
    ["aggregate_bytes", tr("Taille du certificat", "Certificate size")],
    ["aggregate_ns", tr("Temps de création", "Time to create")],
    ["verify_ns", tr("Temps de vérification", "Time to verify")],
    ["peak_memory_bytes", tr("Mémoire maximale", "Peak memory")],
  ] as const;
  const update = () => {
    const pair = pairs[picker.selectedIndex];
    if (!pair) return;
    const { left, right } = pair;
    const start = formatInt(left.n);
    const end = formatInt(right.n);
    const first = rates ? tr("Taux 1/2", "Rate 1/2") : `${start} signatures`;
    const second = rates ? tr("Taux 1/4", "Rate 1/4") : `${end} signatures`;
    const bytes = (row: AggRow) => formatBytes(row.aggregate_bytes.value, "compact");
    const smaller = Number(right.aggregate_bytes.value) < Number(left.aggregate_bytes.value);
    const slower = Number(right.aggregate_ns.value) > Number(left.aggregate_ns.value);
    const summary = rates ? (smaller && slower ? tr(
      `Pour ${start} signatures, le taux 1/4 produit un certificat plus petit que le taux 1/2, mais sa création prend plus de temps.`,
      `For ${start} signatures, rate 1/4 produces a smaller certificate than rate 1/2, but takes longer to create it.`)
      : tr("Comparaison des deux taux sur la même machine.", "Both rates were tested on the same machine."))
      : tr(
        `En passant de ${start} à ${end} signatures, la taille du certificat passe de ${bytes(left)} à ${bytes(right)}.`,
        `Increasing the count from ${start} to ${end} signatures changes certificate size from ${bytes(left)} to ${bytes(right)}.`);
    let note = "";
    if (rates && left.low_memory) note = tr("Les deux essais utilisent le mode mémoire réduite.", "Both runs use low-memory mode.");
    if (construction === "lemur") {
      note = tr("Le banc réutilise les signatures de deux signataires distincts.", "The benchmark replicates signatures from two distinct signers.");
      if (Number(right.n) > 1024) note += tr(" Au-delà de 1 024 signatures, on dépasse le profil prévu.", "Counts above 1,024 exceed the intended profile.");
    }
    if (construction === "falcon-labrador") {
      note = tr("Cette implémentation tierce n’a pas été auditée.", "This third-party implementation has not been audited.");
      if (Number(right.n) === 100) note += tr(" À 100 signatures, certains essais échouent selon les clés utilisées.", "At 100 signatures, some runs fail depending on the keys used.");
    }
    const lines = metrics.map(([key, title]) => {
      const a = Number(left[key].value);
      const b = Number(right[key].value);
      const scale = Math.max(a, b, 1);
      const value = (n: number, label: string) => h("div", { class: "rate-value" },
        h("span", null, label),
        h("strong", null, key.endsWith("_ns") ? formatNs(n) : formatBytes(n, "compact")),
        h("div", { class: "overflow-chart__track", "aria-hidden": "true" },
          h("span", { class: "overflow-chart__fill", style: `transform:scaleX(${n / scale})` })));
      return h("div", { class: "rate-row" },
        h("div", { class: "rate-label" }, title,
          h("strong", null, a ? formatDeviation(Math.round(1000 * (b - a) / a)) : "—")),
        value(a, first), value(b, second));
    });
    output.replaceChildren(
      h("p", { class: "rate-summary" }, summary),
      ...lines,
      h("p", { class: "cost-hint" }, tr(
        `Les écarts sont calculés par rapport à la première colonne (${first}). Chaque ligne a sa propre échelle. Les temps sont des médianes.`,
        `Changes are relative to the first column (${first}). Each row has its own scale. Times are medians.`)),
      note ? h("p", { class: "cost-hint" }, note) : "");
  };
  picker.addEventListener("change", update);
  update();
  return h("div", { class: "bench-chart rate-chart" },
    h("div", { class: "cost-controls" }, h("label", { for: picker.id }, tr("Nombre de signatures", "Number of signatures")), picker),
    output);
}

function aggTable(construction: string, rows: AggRow[]): HTMLElement {
  const cols = [
    tr("Signatures", "Signatures"),
    tr("Agrégat mesuré", "Measured aggregate"),
    tr("Repère du modèle", "Model reference"),
    tr("Agrégation (médiane)", "Aggregation (median)"),
    tr("Vérification (médiane)", "Verification (median)"),
    tr("Mémoire pic", "Peak memory"),
  ] as const;
  const body = rows.map((r) =>
    h(
      "tr",
      null,
      h("th", { scope: "row" }, signersCell(r)),
      h("td", { "data-label": cols[1] }, ...paramCell(r.aggregate_bytes, n => formatBytes(n, "compact"))),
      h("td", { "data-label": cols[2] }, ...aggModelCell(r)),
      h("td", { "data-label": cols[3] }, ...paramCell(r.aggregate_ns, formatNs)),
      h("td", { "data-label": cols[4] }, ...paramCell(r.verify_ns, formatNs)),
      h("td", { "data-label": cols[5] }, ...paramCell(r.peak_memory_bytes, n => formatBytes(n, "compact"))),
    ),
  );
  const first = rows[0];
  const context = AGG_CONTEXT[construction];
  const details = h(
    "div",
    null,
    context === undefined ? null : h("div", { class: "lesson" }, h("p", null, h("strong", null, tr("Limite. ", "Limit. ")), tr(context[0], context[1]))),
    table(aggName(construction), cols, body),
    first === undefined
      ? null
      : h(
          "p",
          { class: "field__help" },
          tr("Implémentation : ", "Implementation: "),
          externalLink(first.repo, first.library),
          tr(". Fichiers de mesure (avec les notes du banc, en anglais) : ", ". Measurement files (with the bench's notes): "),
          ...rows.flatMap((r, i) => [i === 0 ? "" : ", ", externalLink(repoFile(r.source), signersCell(r))]),
          ".",
        ),
  );
  const comparison = aggregationComparison(construction, rows);
  if (!comparison) return details;
  details.className = "more__body";
  return h("div", null, comparison,
    h("details", { class: "more" },
      h("summary", null, tr("Toutes les mesures, le modèle et les sources", "All measurements, model and sources")),
      details));
}

function aggregationSection(a: AggValidation): HTMLElement {
  // The plan's order (docs/plan-palier-5.md), then any other construction.
  const known = Object.keys(AGG_NAMES);
  const rank = (c: string) => (known.includes(c) ? known.indexOf(c) : known.length);
  const constructions = [...new Set(a.rows.map((r) => r.construction))].sort((x, y) => rank(x) - rank(y));
  const picker = h("select", { id: "construction" },
    ...constructions.map(c => h("option", { value: c }, aggName(c))));
  const tables = constructions.map(c => aggTable(c, a.rows.filter(r => r.construction === c)));
  const showTable = () => tables.forEach((table, i) => { table.hidden = i !== picker.selectedIndex; });
  picker.addEventListener("change", showTable);
  showTable();
  const e = a.env;
  const commit = e.bench_commit.replace(/-dirty$/, "");
  return h(
    "section",
    { "aria-labelledby": "agg-title" },
    h("h2", { id: "agg-title" }, tr("Coût d’un certificat agrégé", "Cost of an aggregated certificate")),
    h("p", null, tr("Combien de temps et de mémoire faut-il pour réunir plusieurs signatures dans un seul certificat ?",
      "How much time and memory does it take to combine multiple signatures into one certificate?")),
    h("div", { class: "cost-controls" }, h("label", { for: picker.id }, tr("Méthode d’agrégation", "Aggregation method")), picker),
    ...tables,
    h("details", { class: "more" },
      h("summary", null, tr("Machine et protocole de test", "Test machine and procedure")),
      h("div", { class: "more__body lesson" },
        h("p", null, tr(
          "Nous avons testé les versions des auteurs pour leanVM et Lemur, et une version tierce pour Falcon + LaBRADOR. Chaque certificat a été accepté, puis refusé après modification d’un bit.",
          "We tested the authors’ implementations for leanVM and Lemur and a third-party implementation for Falcon + LaBRADOR. Each certificate passed verification and failed after a single bit was changed.")),
        h(
          "p",
          { class: "field__help" },
          tr(`Machine : ${e.cpu}, ${e.os}. Run du ${formatDate(e.date)}, commit du banc `, `Machine: ${e.cpu}, ${e.os}. Run of ${formatDate(e.date)}, bench commit `),
          externalLink(`https://github.com/noegng/quantum-atlas/commit/${commit}`, commit.slice(0, 7)),
          e.bench_commit.endsWith("-dirty") ? tr(" (arbre modifié : à vérifier)", " (modified tree: to verify)") : "",
          ".",
        ),
      )),
  );
}

function why(): HTMLElement {
  return h(
    "section",
    { "aria-labelledby": "why-title" },
    h("h3", { id: "why-title" }, tr("D'où viennent les écarts, avant de les lire", "Where the gaps come from, before reading them")),
    h(
      "ul",
      { class: "replay__facts" },
      h(
        "li",
        null,
        tr(
          "La machine. Sur ARM (Apple M5), la bibliothèque Ed25519 (curve25519-dalek) et celle de Falcon (fn-dsa) n'utilisent pas leurs instructions vectorielles, réservées à x86_64 ; ML-DSA (RustCrypto) n'en a pour aucune architecture, hors Keccak. Les ratios dépendent donc de la machine et de la bibliothèque.",
          "The machine. On ARM (Apple M5), the Ed25519 library (curve25519-dalek) and the Falcon one (fn-dsa) do not use their vector instructions, which exist for x86_64 only; ML-DSA (RustCrypto) has none on any architecture, Keccak aside. Ratios therefore depend on the machine and the library.",
        ),
      ),
      h(
        "li",
        null,
        tr(
          "Ce qui est mesuré. Notre vérification part des octets reçus : décoder la clé publique fait partie du temps. Pour ML-DSA, ce décodage reconstruit une matrice (ExpandA) et hache la clé. Une mesure qui part d'une clé déjà décodée trouve moins.",
          "What is measured. Our verification starts from the bytes received: decoding the public key is part of the time. For ML-DSA, decoding rebuilds a matrix (ExpandA) and hashes the key. A measurement that starts from an already decoded key finds less.",
        ),
      ),
      h(
        "li",
        null,
        tr(
          "La source. Les ratios publiés (Jump Crypto) ne disent ni le matériel ni la bibliothèque : on ne peut pas refaire leur mesure. Ils restent dans le modèle, marqués « à vérifier ».",
          "The source. The published ratios (Jump Crypto) state neither the hardware nor the library: their measurement cannot be redone. They stay in the model, marked “to verify”.",
        ),
      ),
    ),
    h(
      "p",
      null,
      tr("Ces écarts sont affichés, pas corrigés. Le détail de la méthode est dans le ", "These gaps are shown, not corrected. The method is detailed in the "),
      externalLink(repoFile("docs/journal.md"), tr("journal du projet", "project journal")),
      tr(" (palier 2).", " (in French, step 2)."),
    ),
  );
}

/** How to tell a local measurement, a published value and a computation
 * apart, and the three cases where a comparison is missing or partial. */
function readingGuide(): HTMLElement {
  const chip = (cls: string, text: string) => h("span", { class: `chip ${cls}` }, text);
  return h(
    "details",
    { class: "reading more" },
    h("summary", null, tr("Lire cette page : mesuré, publié, calculé", "Reading this page: measured, published, computed")),
    h(
      "dl",
      { class: "lexicon" },
      h("dt", null, chip("badge--measured", PROVENANCE_LABEL.measured)),
      h("dd", null, tr("mesuré sur notre machine ; le badge ouvre le fichier du banc et ses conditions.", "measured on our machine; the badge opens the bench file and its conditions.")),
      h("dt", null, chip("badge--paper", PROVENANCE_LABEL.paper), " ", chip("badge--spec", PROVENANCE_LABEL.spec)),
      h("dd", null, tr("valeur publiée par une publication ou une norme ; le badge ouvre la source.", "value published in a paper or a standard; the badge opens the source.")),
      h("dt", null, tr("Modèle", "Model")),
      h("dd", null, tr("calculé par le modèle à partir de ces valeurs ; son badge porte la provenance la plus faible de ses entrées.", "computed by the model from these values; its badge carries the weakest provenance of its inputs.")),
      h("dt", null, tr("« pas de valeur »", "“no value”")),
      h("dd", null, tr("donnée absente : rien de publié à comparer (« sans comparaison »).", "missing data: nothing published to compare (“no comparison”).")),
      h("dt", null, tr("« borne », « au-delà »", "“bound”, “beyond”")),
      h("dd", null, tr("jeu de paramètres ou nombre de signataires différent : le chiffre du modèle n'est qu'un repère.", "a different parameter set or number of signers: the model's figure is only a landmark.")),
      h("dt", null, chip("chip--dashed", tr("· à vérifier", "· to verify"))),
      h("dd", null, tr("valeur pas encore confirmée dans sa source primaire.", "value not yet confirmed in its primary source.")),
    ),
  );
}

function measurementChart(v: Validation, label: (id: string) => string): HTMLElement {
  const selector = h("select", { id: "measurement" },
    h("option", { value: "verify_ns" }, tr("Temps de vérification", "Verification time")),
    h("option", { value: "sig_bytes" }, tr("Taille de la signature", "Signature size")),
    h("option", { value: "pk_bytes" }, tr("Taille de la clé publique", "Public key size")));
  const list = h("ul", { class: "bench-rows", "aria-live": "polite" });
  const hint = h("p", { class: "cost-hint" });
  const update = () => {
    hint.textContent = tr(
      "Toutes les barres suivent la même échelle. Un écart positif indique une mesure supérieure au modèle.",
      "All bars share one scale. A positive gap means the measurement exceeds the estimate.",
    ) + (selector.value === "verify_ns" ? tr(
      " Les temps indiqués sont des médianes et incluent le décodage de la clé.",
      " Times are medians and include key decoding.",
    ) : "");
    const gaps = v.gaps.filter(g => g.quantity === selector.value);
    const scale = Math.max(1, ...gaps.flatMap(g => [Number(g.measured), Number(g.model ?? 0)]));
    const format = selector.value === "verify_ns" ? formatNs : formatBytes;
    list.replaceChildren(...gaps.map(g => {
      const pair = (measured: boolean) => {
        const value = measured ? g.measured : g.model;
        return h("div", { class: measured ? "bench-line bench-line--measured" : "bench-line" },
          h("span", null, measured ? tr("Mesuré", "Measured") : tr("Modèle", "Model")),
          value === null ? h("span", { class: "bench-missing" }, tr("Valeur non publiée", "No published value"))
            : h("div", { class: "overflow-chart__track", "aria-hidden": "true" },
                h("span", { class: "overflow-chart__fill", style: `transform:scaleX(${Number(value) / scale})` })),
          value === null ? null : h("div", { class: "bench-number" }, h("strong", null, format(value)), " ", measured ? measuredBadge(g) : renderBadge(badgeModel(g.trace))));
      };
      const gap = g.model === null ? tr("Mesure seule", "Measurement only")
        : g.deviation_permille === undefined || g.ratio_permille === undefined ? tr("Écart indisponible", "Gap unavailable")
        : Number(g.deviation_permille) === 0 ? tr("Aucun écart", "No difference")
        : Math.abs(Number(g.deviation_permille)) >= 500
          ? tr(`Mesure / modèle · ${gapCell(g)}`, `Measured / model · ${gapCell(g)}`)
          : tr(`Écart · ${gapCell(g)}`, `Gap · ${gapCell(g)}`);
      return h("li", null, h("div", { class: "bench-name" },
        h("strong", null, label(g.scheme)), h("span", null, gap)),
        h("div", null, pair(false), pair(true)));
    }));
  };
  selector.addEventListener("change", update);
  update();
  return h("section", { class: "bench-chart", "aria-label": tr("Modèle et mesures", "Model and measurements") },
    h("div", { class: "cost-controls" }, h("label", { for: selector.id }, tr("Comparer", "Compare")), selector,
      h("span", { class: "bench-machine" }, v.env.cpu, " · ", formatDate(v.env.date))),
    list, hint);
}

export function renderValidation(app: HTMLElement, v: Validation | null, labels: Labels, agg: AggValidation | null = null): void {
  const label = (id: string) => labels[id] ?? id;
  if (v === null) {
    app.replaceChildren(
      h("h1", null, tr("Vérifier les mesures", "Check the measures")),
      h("p", { class: "lede" }, tr("Aucune mesure n'est chargée : lancez le banc pqbench (voir le README).", "No measurement is loaded: run the pqbench bench (see the README).")),
    );
    return;
  }
  const measuredUrl = withValues("measured", `${location.origin}${location.pathname}${location.search}#/explorateur`);
  app.replaceChildren(
    h("h1", null, tr("Vérifier les mesures", "Check the measures")),
    h(
      "p",
      { class: "lede" },
      tr(
        "Comparez les prévisions du modèle aux résultats obtenus sur notre machine.",
        "Compare model estimates with results measured on our machine.",
      ),
      " ",
      h("a", { href: measuredUrl }, tr("Voir le modèle avec les valeurs mesurées.", "See the model with the measured values.")),
    ),
    h(
      "div",
      { class: "validation-page" },
      measurementChart(v, label),
      readingGuide(),
      h("h2", { id: "sig-title" }, tr("Signatures : temps et tailles", "Signatures: times and sizes")),
      h("details", { class: "more bench-method" },
        h("summary", null, tr("Conditions de mesure et causes des écarts", "Test conditions and sources of differences")),
        h("div", { class: "more__body" }, runFacts(v), why())),
      timesTable(v, label),
      ratioTable(v, label),
      sizesTable(v, label),
      agg === null ? null : aggregationSection(agg),
    ),
  );
}
