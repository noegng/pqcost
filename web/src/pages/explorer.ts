// Explorer of the model (FR-10 to FR-13). Controls → request → pqcost-core;
// every displayed figure carries the badge of the trace it depends on.

import { saturationChart, loadChart, qcChart } from "../charts";
import { CoreError, EXPECTED_API_VERSION, type Core } from "../core";
import { announce, h } from "../dom";
import {
  buildRequest,
  fromRequest,
  loadSweep,
  logGrid,
  qcOptions,
  qcSweep,
  saturationByScheme,
  type Catalog,
  type Controls,
  type PkMode,
  type QcOption,
} from "../explorer-model";
import { fieldLabel, limitText, showField, traceFor } from "../fields";
import { formatBytes, formatDate } from "../format";
import { pick, tr } from "../i18n";
import { parseJson, pointer } from "../json";
import { latestRun, measuredField, valuesMode, withValues, type Values } from "../measured-model";
import { badgeModel, renderBadge } from "../provenance";
import type { Json } from "../types";

// The core's 5 frozen reference scenarios (PRD §9.2), used as presets.
const RAW = import.meta.glob("../../../crates/pqcost-core/tests/scenarios/*.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

interface Preset {
  id: string;
  name: string;
  nameEn: string | undefined;
  request: Json;
}

const PRESETS: Preset[] = Object.entries(RAW)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, text]) => {
    const s = parseJson(text) as { name: string; name_en?: string; request: Json };
    return { id: path.split("/").pop()?.replace(".json", "") ?? path, name: s.name, nameEn: s.name_en, request: s.request };
  });

const GROUPS: Array<{ title: () => string; fields: string[] }> = [
  { title: () => "Transaction", fields: ["/tx/total_bytes", "/tx/auth_bytes", "/tx/legacy/margin_bytes", "/tx/v1/margin_bytes"] },
  { title: () => tr("Bande passante", "Bandwidth"), fields: ["/bandwidth/tx_bytes_per_s", "/bandwidth/tx_bits_per_s", "/bandwidth/auth_bytes_per_s"] },
  { title: () => "Ledger", fields: ["/ledger/bytes", "/ledger/bytes_per_day"] },
  { title: () => tr("Vérification", "Verification"), fields: ["/cpu/verify_ns_per_tx", "/cpu/core_ns_per_s", "/cpu/cores_busy"] },
  { title: () => tr("Certificat de quorum", "Quorum certificate"), fields: ["/qc/total_bytes", "/qc/quorum", "/qc/certificate_bytes", "/qc/bitmap_bytes", "/qc/basis", "/qc/msgs/votes_per_node", "/qc/msgs/vote_bytes_per_node", "/qc/msgs/votes_network"] },
  { title: () => tr("Frontière de saturation", "Saturation frontier"), fields: ["/saturation/max_tps", "/saturation/limiting", "/saturation/incomplete", "/saturation/network/max_tps", "/saturation/disk/max_tps", "/saturation/cpu/max_tps"] },
];

// ---- form helpers ----------------------------------------------------------

function field(label: string, control: HTMLElement, help?: string): HTMLElement {
  return h("label", { class: "field" }, h("span", { class: "field__label" }, label), control, help === undefined ? null : h("span", { class: "field__help" }, help));
}

function select(name: string, options: Array<[string, string, string?]>): HTMLSelectElement {
  const s = h("select", { name });
  let group: HTMLOptGroupElement | null = null;
  for (const [value, text, g] of options) {
    const o = h("option", { value }, text);
    if (g !== undefined) {
      if (group === null || group.label !== g) {
        group = h("optgroup", { label: g });
        s.append(group);
      }
      group.append(o);
    } else s.append(o);
  }
  return s;
}

function numberInput(name: string, min: number, placeholder = ""): HTMLInputElement {
  return h("input", { name, type: "number", min: String(min), step: "1", inputmode: "numeric", placeholder });
}

// ---- page ------------------------------------------------------------------

let previous: AbortController | undefined;
// The scenario on screen, kept when the page is drawn again (language switch).
let kept: { preset: string; controls: Controls } | undefined;

export function renderExplorer(app: HTMLElement, core: Core): void {
  const cat = core.catalog() as unknown as Catalog;
  const schemes = Object.values(cat.schemes);
  const schemeOpts = schemes.map((s): [string, string] => [s.id, s.label]);
  const pkOpts: Array<[string, string]> = [
    ["carried", tr("portée à chaque transaction", "carried in every transaction")],
    ["registered", tr("enregistrée une fois (référencée)", "registered once (referenced)")],
  ];
  const qcOpts = qcOptions(cat);
  const hwProfile = cat.hardware;

  const form = h("form", { class: "controls", "aria-label": tr("Paramètres du scénario", "Scenario parameters") });
  const preset = select("preset", [["", tr("Personnalisé", "Custom")], ...PRESETS.map((p): [string, string] => [p.id, pick(p.name, p.nameEn)])]);
  const scheme = select("scheme", schemeOpts);
  const pk = select("pk", pkOpts);
  const hybrid = select("hybrid", [["", tr("aucun", "none")], ...schemeOpts]);
  const hybridPk = select("hybridPk", pkOpts);
  const signers = numberInput("signers", 1);
  const message = numberInput("message", 0, tr("transfert simple", "simple transfer"));
  const tps = numberInput("tps", 0);
  const retention = numberInput("retention", 0);
  const validators = numberInput("validators", 1);
  const qc = select("qc", qcOpts.map((o): [string, string, string] => [o.key, o.label, o.group]));
  const profile = select("profile", Object.values(hwProfile).map((p): [string, string] => [p.id, pick(p.label, p.label_en)]));
  const fromProfile = tr("profil", "profile");
  const cores = numberInput("cores", 1, fromProfile);
  const link = numberInput("link", 1, fromProfile);
  const disk = numberInput("disk", 1, fromProfile);

  // FR-30: published values or values measured on our bench.
  const run = latestRun();
  const machine = run[0]?.env;
  const valuesRadio = (v: Values, label: string) =>
    h(
      "label",
      { class: "choice" },
      h("input", { type: "radio", name: "values", value: v, ...(valuesMode() === v ? { checked: "" } : {}) }),
      label,
    );
  // The question comes first: a resolved example, its main setting and its
  // verdict on one screen. Every other setting waits in a panel named after
  // the question it answers.
  const panel = (title: string, ...body: HTMLElement[]) => h("details", { class: "more" }, h("summary", null, title), h("div", { class: "more__body" }, ...body));
  const main = h(
    "fieldset",
    { class: "ask__controls" },
    h("legend", null, tr("Votre transaction", "Your transaction")),
    field(tr("Exemple de départ", "Starting example"), preset, tr("Les 5 scénarios de référence du cœur ; toute modification passe en « personnalisé ».", "The core's 5 reference scenarios; any change switches to “custom”.")),
    field(tr("Schéma de signature", "Signature scheme"), scheme),
    field(tr("Clé publique", "Public key"), pk, tr("Portée : la clé voyage dans chaque transaction. Enregistrée : elle est publiée une fois, puis référencée.", "Carried: the key travels in every transaction. Registered: it is published once, then referenced.")),
  );
  const more = h(
    "div",
    { class: "more-list" },
    panel(
      tr("Combien de signataires, quel message ?", "How many signers, which message?"),
      field(tr("Signataires par transaction", "Signers per transaction"), signers),
      field(tr("Message (octets)", "Message (bytes)"), message, tr("Vide : message d'un transfert simple (paramètre sourcé).", "Empty: message of a simple transfer (sourced parameter).")),
      field(tr("Hybride avec", "Hybrid with"), hybrid, tr("Deuxième signature par signataire, ex. Ed25519 pendant une migration.", "Second signature per signer, e.g. Ed25519 during a migration.")),
      field(tr("Clé du second schéma", "Key of the second scheme"), hybridPk),
    ),
    panel(
      tr("Quel débit, combien de stockage ?", "Which throughput, how much storage?"),
      field(tr("Débit (TPS)", "Throughput (TPS)"), tps),
      field(tr("Rétention du ledger (jours)", "Ledger retention (days)"), retention),
    ),
    panel(
      tr("Quel consensus ?", "Which consensus?"),
      field(tr("Validateurs (n)", "Validators (n)"), validators),
      field(tr("Certificat de quorum", "Quorum certificate"), qc),
    ),
    panel(
      tr("Sur quel matériel ?", "On which hardware?"),
      field(tr("Profil", "Profile"), profile),
      field(tr("Cœurs", "Cores"), cores, tr("Vide : valeur du profil.", "Empty: the profile's value.")),
      field(tr("Lien (bit/s)", "Link (bit/s)"), link),
      field(tr("Disque du ledger (octets)", "Ledger disk (bytes)"), disk),
    ),
    panel(
      tr("Valeurs publiées ou mesurées ?", "Published or measured values?"),
      h(
        "div",
        { role: "radiogroup", "aria-label": tr("Valeurs", "Values") },
        valuesRadio("paper", tr("Publications et hypothèses (par défaut)", "Publications and assumptions (default)")),
        valuesRadio(
          "measured",
          machine === undefined
            ? tr("Mesurées (aucune mesure chargée)", "Measured (no measurement loaded)")
            : tr(`Mesurées sur notre banc (${machine.cpu}, ${formatDate(machine.date)})`, `Measured on our bench (${machine.cpu}, ${formatDate(machine.date)})`),
        ),
      ),
      h(
        "p",
        { class: "field__help" },
        tr("Seuls les temps de vérification changent : les tailles restent celles des normes. Écarts entre les deux : ", "Only verification times change: sizes stay those of the standards. Gaps between the two: "),
        h("a", { href: "#/validation" }, tr("Vérifier les mesures", "Check the measures")),
        ".",
      ),
    ),
    h("p", { class: "field__help" }, tr("Les valeurs saisies sont des entrées : seuls les paramètres sourcés portent une provenance.", "Values entered are inputs: only sourced parameters carry a provenance.")),
  );

  const alert = h("p", { class: "status status--error", role: "alert", hidden: "" });
  const txBox = h("section", { class: "txfit", "aria-labelledby": "txfit-title" });
  const metrics = h("div", { class: "metrics" });
  const charts = h("div", { class: "charts" });
  form.append(h("div", { class: "ask" }, main, h("div", { class: "ask__answer" }, alert, txBox)), h("h2", { class: "more-title" }, tr("Affiner le scénario", "Refine the scenario")), more);
  const results = h("div", { class: "results" }, h("h2", null, tr("Ce que coûte ce scénario au réseau", "What this scenario costs the network")), metrics, h("h2", null, tr("Courbes", "Charts")), charts);

  app.replaceChildren(
    h("h1", null, tr("Simuler un scénario", "Simulate a scenario")),
    h("p", { class: "lede" }, tr("Une transaction signée en post-quantique tient-elle encore dans un paquet Solana ? Chaque chiffre est recalculé par le modèle pqcost-core dans votre navigateur.", "Does a transaction signed post-quantum still fit in a Solana packet? Every figure is recomputed by the pqcost-core model in your browser.")),
    h("div", { class: "explorer" }, form, results),
  );

  // ---- state <-> controls ----
  const setNum = (el: HTMLInputElement, v: number | null) => (el.value = v === null ? "" : String(v));
  function fill(c: Controls): void {
    scheme.value = c.primary.scheme;
    pk.value = c.primary.pk;
    hybrid.value = c.secondary?.scheme ?? "";
    hybridPk.value = c.secondary?.pk ?? "carried";
    setNum(signers, c.signers);
    setNum(message, c.messageBytes);
    setNum(tps, c.tps);
    setNum(retention, c.retentionDays);
    setNum(validators, c.validators);
    qc.value = c.qc;
    profile.value = c.profile;
    setNum(cores, c.cores);
    setNum(link, c.linkBps);
    setNum(disk, c.diskBytes);
    hybridPk.disabled = hybrid.value === "";
  }

  function read(): Controls {
    const int = (el: HTMLInputElement, label: string): number => {
      const v = el.valueAsNumber;
      if (!Number.isSafeInteger(v) || v < Number(el.min)) throw new CoreError("input", tr(`${label} : entier ≥ ${el.min} attendu`, `${label}: integer ≥ ${el.min} expected`));
      return v;
    };
    const opt = (el: HTMLInputElement, label: string): number | null => (el.value.trim() === "" ? null : int(el, label));
    return {
      primary: { scheme: scheme.value, pk: pk.value as PkMode },
      secondary: hybrid.value === "" ? null : { scheme: hybrid.value, pk: hybridPk.value as PkMode },
      signers: int(signers, tr("Signataires", "Signers")),
      messageBytes: opt(message, "Message"),
      tps: int(tps, tr("Débit", "Throughput")),
      retentionDays: int(retention, tr("Rétention", "Retention")),
      validators: int(validators, tr("Validateurs", "Validators")),
      qc: qc.value,
      profile: profile.value,
      cores: opt(cores, tr("Cœurs", "Cores")),
      linkBps: opt(link, tr("Lien", "Link")),
      diskBytes: opt(disk, tr("Disque", "Disk")),
    };
  }

  // ---- rendering ----
  /** The same scenario with the other key transport, evaluated by the core:
   * the effect of the main setting, shown under the verdict. */
  function otherKey(c: Controls): HTMLElement | null {
    const flipped: Controls = { ...c, primary: { ...c.primary, pk: c.primary.pk === "carried" ? "registered" : "carried" } };
    let r: Json;
    try {
      r = core.evaluate({ ...(buildRequest(flipped, cat, EXPECTED_API_VERSION) as { [k: string]: Json }), ...measuredField(valuesMode()) });
    } catch {
      return null;
    }
    const total = pointer(r, "/tx/total_bytes");
    if (typeof total !== "number" && typeof total !== "bigint") return null;
    const verdicts = (["legacy", "v1"] as const).map((k) => `${showField(`/tx/${k}/fits`, pointer(r, `/tx/${k}/fits`)).text} ${tr("dans", "in")} ${limitText(r, `/tx/${k}/limit_bytes`)}`);
    return h(
      "p",
      { class: "txfit__other" },
      flipped.primary.pk === "registered" ? tr("Avec la clé enregistrée : ", "With the key registered: ") : tr("Avec la clé portée : ", "With the key carried: "),
      h("strong", null, formatBytes(total)),
      ` (${verdicts.join(", ")}).`,
    );
  }

  function renderTx(r: Json, c: Controls): void {
    // Sizes and limits all come from the core's result (params/).
    const int = (path: string): number => {
      const v = pointer(r, path);
      if (typeof v !== "number" && typeof v !== "bigint") throw new CoreError("result", `${path} ${tr("absent du résultat", "missing from the result")}`);
      return Number(v);
    };
    const total = int("/tx/total_bytes");
    const limits = ["legacy", "v1"] as const;
    const scale = Math.max(total, ...limits.map((k) => int(`/tx/${k}/limit_bytes`)));
    const bar = h("div", { class: "txbar", role: "img", "aria-label": tr(`Transaction de ${total} octets`, `Transaction of ${total} bytes`) });
    bar.append(h("div", { class: "txbar__fill", style: `width:${(100 * total) / scale}%` }));
    for (const k of limits) {
      const lim = int(`/tx/${k}/limit_bytes`);
      bar.append(h("div", { class: "txbar__limit", style: `left:${(100 * lim) / scale}%` }, h("span", null, formatBytes(lim))));
    }
    const verdicts = limits.map((k) => {
      const shown = showField(`/tx/${k}/fits`, pointer(r, `/tx/${k}/fits`));
      return h("li", { class: `tone--${shown.tone}` }, h("span", { class: "value" }, shown.text), ` ${tr("dans", "in")} ${limitText(r, `/tx/${k}/limit_bytes`)}`);
    });
    const trace = traceFor(r, "/tx/total_bytes");
    txBox.replaceChildren(
      h("h2", { id: "txfit-title" }, tr("La transaction tient-elle dans un paquet ?", "Does the transaction fit in a packet?")),
      h("p", { class: "txfit__size" }, formatBytes(total), " ", trace === undefined ? null : renderBadge(badgeModel(trace))),
      bar,
      h("ul", { class: "txfit__verdicts" }, ...verdicts),
      otherKey(c) ?? "",
    );
    window.clearTimeout(sayTimer);
    sayTimer = window.setTimeout(
      () => announce(`${tr("Transaction de", "Transaction of")} ${formatBytes(total)} : ${verdicts.map((v) => v.textContent ?? "").join(", ")}.`),
      600,
    );
  }

  function renderMetrics(r: Json): void {
    metrics.replaceChildren(
      ...GROUPS.map((g) => {
        const present = g.fields.filter((f) => pointer(r, f) !== undefined);
        const trace = traceFor(r, present[0] ?? g.fields[0] ?? "");
        // An empty trace next to an unknown value would read as "user input":
        // the value already says it is unknown, so no badge then.
        const badge = trace === undefined || trace.params.length === 0 ? null : renderBadge(badgeModel(trace));
        return h(
          "section",
          { class: "metric" },
          h("h3", null, g.title(), " ", badge),
          h(
            "dl",
            null,
            ...present.flatMap((f) => {
              const shown = showField(f, pointer(r, f));
              return [h("dt", null, fieldLabel(f, r)), h("dd", { class: `tone--${shown.tone}` }, h("span", { class: "value" }, shown.text))];
            }),
          ),
        );
      }),
    );
  }

  function renderCharts(c: Controls, req: Json): void {
    const width = Math.max(300, Math.min(charts.clientWidth || 700, 900));
    const bls = qcOpts.filter((o) => o.key === "bls:compressed");
    const individual = ["falcon-512", "ml-dsa-44", "slh-dsa-128s"]
      .map((id) => qcOpts.find((o) => o.key === `individual:${id}`))
      .filter((o): o is QcOption => o !== undefined);
    // At most 8 categorical series per chart (validated palette): anything
    // beyond is named under the chart, never dropped silently.
    const allAggs = qcOpts.filter((o) => o.key.startsWith("agg:"));
    const aggs = allAggs.slice(0, 8);
    const omitted = (xs: Array<{ label: string }>, kept: number) =>
      xs.length > kept ? ` ${tr("Non tracés faute de couleur (voir le sélecteur de certificat) : ", "Not drawn for lack of colours (see the certificate selector): ")}${xs.slice(kept).map((x) => x.label).join(", ")}.` : "";
    const grid = logGrid(10, 100_000);
    const ref = qcSweep(core, req, bls, grid);
    const pqSchemes = schemes.slice(0, 8);
    const schemeNote = omitted(schemes, 8);
    const tpsGrid = Array.from({ length: 21 }, (_, i) => Math.round((i * Math.max(c.tps, 1000) * 2) / 20));
    const load = loadSweep(core, req, pqSchemes, c.primary.pk, tpsGrid);
    const loadSeries = [...new Set(load.map((p) => p.series))];
    charts.replaceChildren(
      qcChart(
        tr("Certificat de quorum sans agrégation", "Quorum certificate without aggregation"),
        tr(
          "Signatures individuelles : le certificat croît avec le quorum (fraction de n fixée par le paramètre consensus.quorum). Trait gris : BLS compressé, référence pré-quantique.",
          "Individual signatures: the certificate grows with the quorum (fraction of n set by the consensus.quorum parameter). Grey line: compressed BLS, pre-quantum reference.",
        ),
        individual.map((o) => o.label),
        qcSweep(core, req, individual, grid),
        ref,
        width,
      ),
      qcChart(
        tr("Certificat de quorum avec agrégation post-quantique", "Quorum certificate with post-quantum aggregation"),
        tr(
          "Tailles publiées, interpolées entre les points. Point creux : borne supérieure ou hors des points publiés, à lire avec prudence. La plupart des constructions n'ont qu'un point publié, à grand n : leur ligne plate est cette borne, pas une mesure.",
          "Published sizes, interpolated between points. Hollow dot: upper bound or outside the published points, to be read with care. Most constructions have a single published point, at large n: their flat line is that bound, not a measurement.",
        ) + omitted(allAggs, 8),
        aggs.map((o) => o.label),
        qcSweep(core, req, aggs, grid),
        ref,
        width,
      ),
      saturationChart(saturationByScheme(core, req, schemes, c.primary.pk), width),
      loadChart(load, loadSeries, "bandwidthBytesPerS", tr("Débit entrant par validateur", "Incoming throughput per validator"), tr("octets/s", "bytes/s"), c.tps, width, schemeNote),
      loadChart(load, loadSeries, "ledgerBytes", tr(`Ledger sur ${c.retentionDays} jours`, `Ledger over ${c.retentionDays} days`), tr("octets", "bytes"), c.tps, width, schemeNote),
    );
  }

  let chartTimer: number | undefined;
  let sayTimer: number | undefined;
  function update(): void {
    hybridPk.disabled = hybrid.value === "";
    let c: Controls;
    let req: Json;
    let r: Json;
    try {
      c = read();
      req = { ...(buildRequest(c, cat, EXPECTED_API_VERSION) as { [k: string]: Json }), ...measuredField(valuesMode()) };
      r = core.evaluate(req);
    } catch (e) {
      alert.hidden = false;
      alert.textContent =
        e instanceof CoreError
          ? e.kind === "input"
            ? `${tr("Saisie invalide : ", "Invalid input: ")}${e.message}.`
            : tr(`Le modèle refuse ce scénario (${e.kind}) : ${e.message}`, `The model refuses this scenario (${e.kind}): ${e.message}`)
          : String(e);
      return;
    }
    alert.hidden = true;
    kept = { preset: preset.value, controls: c };
    renderTx(r, c);
    renderMetrics(r);
    window.clearTimeout(chartTimer);
    chartTimer = window.setTimeout(() => renderCharts(c, req), 120);
  }

  form.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === "values") {
      history.replaceState(null, "", withValues(t.value === "measured" ? "measured" : "paper"));
      update();
      return;
    }
    if (e.target === preset) {
      const p = PRESETS.find((x) => x.id === preset.value);
      if (p !== undefined) fill(fromRequest(p.request));
    } else preset.value = "";
    update();
  });
  form.addEventListener("submit", (e) => e.preventDefault());

  // Charts follow the width and the light/dark theme; listeners of a previous
  // visit are dropped.
  previous?.abort();
  const live = new AbortController();
  previous = live;
  let resizeTimer: number | undefined;
  const redraw = () => {
    if (!charts.isConnected) return live.abort();
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(update, 200);
  };
  window.addEventListener("resize", redraw, { signal: live.signal });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", redraw, { signal: live.signal });

  const first = PRESETS.find((p) => p.id.startsWith("02-")) ?? PRESETS[0];
  if (kept !== undefined) {
    preset.value = kept.preset;
    fill(kept.controls);
  } else if (first !== undefined) {
    preset.value = first.id;
    fill(fromRequest(first.request));
  }
  update();
}
