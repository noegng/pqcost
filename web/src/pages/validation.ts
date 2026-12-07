// Page « Validation » (FR-31): the model's values next to those measured by
// pqbench, parameter by parameter. Gaps come from pqcost-core
// (`validation`); they are shown, never corrected (CLAUDE.md §2.7).

import { h, externalLink } from "../dom";
import { formatBytes, formatDate, formatDeviation, formatFactor, formatNs } from "../format";
import { tr } from "../i18n";
import { repoFile, withValues } from "../measured-model";
import { paramBadgeModel, renderBadge, badgeModel } from "../provenance";
import type { Gap, Validation } from "../types";

type Labels = Readonly<Record<string, string>>;

// Label, status and source of a measured value come from the core.
const measuredBadge = (g: Gap) => renderBadge(paramBadgeModel(g.measured_param));

function modelCell(g: Gap, show: (v: NonNullable<Gap["model"]>) => string): Array<Node | string> {
  if (g.model === null) return [tr("aucune valeur publiée", "no published value")];
  return [show(g.model), " ", renderBadge(badgeModel(g.trace))];
}

function gapCell(g: Gap): string {
  if (g.model === null) return tr("nouveau", "new");
  if (g.deviation_permille === undefined || g.ratio_permille === undefined) return "—";
  if (Number(g.deviation_permille) === 0) return tr("identique", "identical");
  // Beyond ±50 %, a factor reads better than a percentage.
  return Math.abs(Number(g.deviation_permille)) < 500 ? formatDeviation(g.deviation_permille) : formatFactor(g.ratio_permille);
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
  return table(tr("Vérification rapportée à Ed25519", "Verification relative to Ed25519"), cols, rows);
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
  return table(tr("Tailles : la norme et ce que produit la bibliothèque (FR-22)", "Sizes: the standard and what the library produces (FR-22)"), cols, rows);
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
      externalLink(`https://github.com/noegng/pqcost/commit/${commit}`, commit.slice(0, 7)),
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

function why(): HTMLElement {
  return h(
    "section",
    { "aria-labelledby": "why-title" },
    h("h2", { id: "why-title" }, tr("D'où viennent les écarts", "Where the gaps come from")),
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

export function renderValidation(app: HTMLElement, v: Validation | null, labels: Labels): void {
  const label = (id: string) => labels[id] ?? id;
  if (v === null) {
    app.replaceChildren(
      h("h1", null, tr("Validation", "Validation")),
      h("p", { class: "lede" }, tr("Aucune mesure n'est chargée : lancez le banc pqbench (voir le README).", "No measurement is loaded: run the pqbench bench (see the README).")),
    );
    return;
  }
  const measuredUrl = withValues("measured", `${location.origin}${location.pathname}${location.search}#/explorateur`);
  app.replaceChildren(
    h("h1", null, tr("Validation : le modèle face aux mesures", "Validation: the model against measurements")),
    h(
      "p",
      { class: "lede" },
      tr(
        "Le modèle part des chiffres publiés et de quelques hypothèses. Notre banc mesure les mêmes schémas, avec de vraies bibliothèques. Pour chaque paramètre mesuré, voici les deux valeurs et leur écart.",
        "The model starts from published figures and a few assumptions. Our bench measures the same schemes, with real libraries. For each measured parameter, here are both values and their gap.",
      ),
      " ",
      h("a", { href: measuredUrl }, tr("Voir le modèle avec les valeurs mesurées.", "See the model with the measured values.")),
    ),
    h("div", { class: "validation-page" }, runFacts(v), timesTable(v, label), ratioTable(v, label), sizesTable(v, label), why()),
  );
}
