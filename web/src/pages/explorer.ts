// Explorer of the model (FR-10 to FR-13). Controls → request → pqcost-core;
// every displayed figure carries the badge of the trace it depends on.

import { saturationChart, loadChart, qcChart } from "../charts";
import { CoreError, EXPECTED_API_VERSION, type Core } from "../core";
import { h } from "../dom";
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
import { formatBytes } from "../format";
import { parseJson, pointer } from "../json";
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
  request: Json;
}

const PRESETS: Preset[] = Object.entries(RAW)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, text]) => {
    const s = parseJson(text) as { name: string; request: Json };
    return { id: path.split("/").pop()?.replace(".json", "") ?? path, name: s.name, request: s.request };
  });

const GROUPS: Array<{ title: string; fields: string[] }> = [
  { title: "Transaction", fields: ["/tx/total_bytes", "/tx/auth_bytes", "/tx/legacy/margin_bytes", "/tx/v1/margin_bytes"] },
  { title: "Bande passante", fields: ["/bandwidth/tx_bytes_per_s", "/bandwidth/tx_bits_per_s", "/bandwidth/auth_bytes_per_s"] },
  { title: "Ledger", fields: ["/ledger/bytes", "/ledger/bytes_per_day"] },
  { title: "Vérification", fields: ["/cpu/verify_ns_per_tx", "/cpu/core_ns_per_s", "/cpu/cores_busy"] },
  { title: "Certificat de quorum", fields: ["/qc/total_bytes", "/qc/quorum", "/qc/certificate_bytes", "/qc/bitmap_bytes", "/qc/basis", "/qc/msgs/votes_per_node", "/qc/msgs/vote_bytes_per_node", "/qc/msgs/votes_network"] },
  { title: "Frontière de saturation", fields: ["/saturation/max_tps", "/saturation/limiting", "/saturation/incomplete", "/saturation/network/max_tps", "/saturation/disk/max_tps", "/saturation/cpu/max_tps"] },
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

export function renderExplorer(app: HTMLElement, core: Core): void {
  const cat = core.catalog() as unknown as Catalog;
  const schemes = Object.values(cat.schemes);
  const schemeOpts = schemes.map((s): [string, string] => [s.id, s.label]);
  const pkOpts: Array<[string, string]> = [
    ["carried", "portée à chaque transaction"],
    ["registered", "enregistrée une fois (référencée)"],
  ];
  const qcOpts = qcOptions(cat);
  const hwProfile = cat.hardware;

  const form = h("form", { class: "controls", "aria-label": "Paramètres du scénario" });
  const preset = select("preset", [["", "Personnalisé"], ...PRESETS.map((p): [string, string] => [p.id, p.name])]);
  const scheme = select("scheme", schemeOpts);
  const pk = select("pk", pkOpts);
  const hybrid = select("hybrid", [["", "aucun"], ...schemeOpts]);
  const hybridPk = select("hybridPk", pkOpts);
  const signers = numberInput("signers", 1);
  const message = numberInput("message", 0, "transfert simple");
  const tps = numberInput("tps", 0);
  const retention = numberInput("retention", 0);
  const validators = numberInput("validators", 1);
  const qc = select("qc", qcOpts.map((o): [string, string, string] => [o.key, o.label, o.group]));
  const profile = select("profile", Object.values(hwProfile).map((p): [string, string] => [p.id, p.label]));
  const cores = numberInput("cores", 1, "profil");
  const link = numberInput("link", 1, "profil");
  const disk = numberInput("disk", 1, "profil");

  form.append(
    h("fieldset", null, h("legend", null, "Scénario"), field("Scénario de référence", preset, "Les 5 scénarios figés du cœur ; toute modification passe en « personnalisé »."), h("p", { class: "field__help" }, "Les valeurs saisies ici sont des entrées : seuls les paramètres sourcés portent une provenance.")),
    h("fieldset", null, h("legend", null, "Signature"), field("Schéma", scheme), field("Clé publique", pk), field("Hybride avec", hybrid, "Deuxième signature par signataire, ex. Ed25519 pendant une migration."), field("Clé du second schéma", hybridPk), field("Signataires par transaction", signers), field("Message (octets)", message, "Vide : message d'un transfert simple (paramètre sourcé).")),
    h("fieldset", null, h("legend", null, "Réseau et consensus"), field("Débit (TPS)", tps), field("Rétention du ledger (jours)", retention), field("Validateurs (n)", validators), field("Certificat de quorum", qc)),
    h("fieldset", null, h("legend", null, "Matériel du validateur"), field("Profil", profile), field("Cœurs", cores, "Vide : valeur du profil."), field("Lien (bit/s)", link), field("Disque du ledger (octets)", disk)),
  );

  const alert = h("p", { class: "status status--error", role: "alert", hidden: "" });
  const txBox = h("section", { class: "txfit", "aria-labelledby": "txfit-title" });
  const metrics = h("div", { class: "metrics" });
  const charts = h("div", { class: "charts" });
  const results = h("div", { class: "results", "aria-live": "polite" }, alert, txBox, metrics, h("h2", null, "Courbes"), charts);

  app.replaceChildren(
    h("h1", null, "Explorateur du modèle"),
    h("p", { class: "lede" }, "Faites varier le schéma, le débit, le nombre de validateurs, le certificat ou le matériel : chaque chiffre est recalculé par pqcost-core dans votre navigateur."),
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
      if (!Number.isSafeInteger(v) || v < Number(el.min)) throw new CoreError("input", `${label} : entier ≥ ${el.min} attendu`);
      return v;
    };
    const opt = (el: HTMLInputElement, label: string): number | null => (el.value.trim() === "" ? null : int(el, label));
    return {
      primary: { scheme: scheme.value, pk: pk.value as PkMode },
      secondary: hybrid.value === "" ? null : { scheme: hybrid.value, pk: hybridPk.value as PkMode },
      signers: int(signers, "Signataires"),
      messageBytes: opt(message, "Message"),
      tps: int(tps, "Débit"),
      retentionDays: int(retention, "Rétention"),
      validators: int(validators, "Validateurs"),
      qc: qc.value,
      profile: profile.value,
      cores: opt(cores, "Cœurs"),
      linkBps: opt(link, "Lien"),
      diskBytes: opt(disk, "Disque"),
    };
  }

  // ---- rendering ----
  function renderTx(r: Json): void {
    // Sizes and limits all come from the core's result (params/).
    const int = (path: string): number => {
      const v = pointer(r, path);
      if (typeof v !== "number" && typeof v !== "bigint") throw new CoreError("result", `${path} absent du résultat`);
      return Number(v);
    };
    const total = int("/tx/total_bytes");
    const limits = ["legacy", "v1"] as const;
    const scale = Math.max(total, ...limits.map((k) => int(`/tx/${k}/limit_bytes`)));
    const bar = h("div", { class: "txbar", role: "img", "aria-label": `Transaction de ${total} octets` });
    bar.append(h("div", { class: "txbar__fill", style: `width:${(100 * total) / scale}%` }));
    for (const k of limits) {
      const lim = int(`/tx/${k}/limit_bytes`);
      bar.append(h("div", { class: "txbar__limit", style: `left:${(100 * lim) / scale}%` }, h("span", null, formatBytes(lim))));
    }
    const verdicts = limits.map((k) => {
      const shown = showField(`/tx/${k}/fits`, pointer(r, `/tx/${k}/fits`));
      return h("li", { class: `tone--${shown.tone}` }, h("span", { class: "value" }, shown.text), ` dans ${limitText(r, `/tx/${k}/limit_bytes`)}`);
    });
    const trace = traceFor(r, "/tx/total_bytes");
    txBox.replaceChildren(
      h("h2", { id: "txfit-title" }, "La transaction tient-elle dans un paquet ?"),
      h("p", { class: "txfit__size" }, formatBytes(total), " ", trace === undefined ? null : renderBadge(badgeModel(trace))),
      bar,
      h("ul", { class: "txfit__verdicts" }, ...verdicts),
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
          h("h3", null, g.title, " ", badge),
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
      xs.length > kept ? ` Non tracés faute de couleur (voir le sélecteur de certificat) : ${xs.slice(kept).map((x) => x.label).join(", ")}.` : "";
    const grid = logGrid(10, 100_000);
    const ref = qcSweep(core, req, bls, grid);
    const pqSchemes = schemes.slice(0, 8);
    const schemeNote = omitted(schemes, 8);
    const tpsGrid = Array.from({ length: 21 }, (_, i) => Math.round((i * Math.max(c.tps, 1000) * 2) / 20));
    const load = loadSweep(core, req, pqSchemes, c.primary.pk, tpsGrid);
    const loadSeries = [...new Set(load.map((p) => p.series))];
    charts.replaceChildren(
      qcChart("Certificat de quorum sans agrégation", "Signatures individuelles : le certificat croît avec le quorum (fraction de n fixée par le paramètre consensus.quorum). Trait gris : BLS compressé, référence pré-quantique.", individual.map((o) => o.label), qcSweep(core, req, individual, grid), ref, width),
      qcChart("Certificat de quorum avec agrégation post-quantique", "Tailles publiées, interpolées entre les points. Point creux : borne supérieure ou hors des points publiés, à lire avec prudence. La plupart des constructions n'ont qu'un point publié, à grand n : leur ligne plate est cette borne, pas une mesure." + omitted(allAggs, 8), aggs.map((o) => o.label), qcSweep(core, req, aggs, grid), ref, width),
      saturationChart(saturationByScheme(core, req, schemes, c.primary.pk), width),
      loadChart(load, loadSeries, "bandwidthBytesPerS", "Débit entrant par validateur", "octets/s", c.tps, width, schemeNote),
      loadChart(load, loadSeries, "ledgerBytes", `Ledger sur ${c.retentionDays} jours`, "octets", c.tps, width, schemeNote),
    );
  }

  let chartTimer: number | undefined;
  function update(): void {
    hybridPk.disabled = hybrid.value === "";
    let c: Controls;
    let req: Json;
    let r: Json;
    try {
      c = read();
      req = buildRequest(c, cat, EXPECTED_API_VERSION);
      r = core.evaluate(req);
    } catch (e) {
      alert.hidden = false;
      alert.textContent =
        e instanceof CoreError
          ? e.kind === "input"
            ? `Saisie invalide : ${e.message}.`
            : `Le modèle refuse ce scénario (${e.kind}) : ${e.message}`
          : String(e);
      return;
    }
    alert.hidden = true;
    renderTx(r);
    renderMetrics(r);
    window.clearTimeout(chartTimer);
    chartTimer = window.setTimeout(() => renderCharts(c, req), 120);
  }

  form.addEventListener("input", (e) => {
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
  if (first !== undefined) {
    preset.value = first.id;
    fill(fromRequest(first.request));
  }
  update();
}
