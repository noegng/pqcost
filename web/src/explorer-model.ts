// Explorer (FR-10 to FR-13): controls → request, presets, and input sweeps
// for the charts. Every point is computed by pqcost-core; this file only
// chooses which inputs to send.

import { CoreError, type Core } from "./core";
import { pointer } from "./json";
import type { Int, Json, Trace } from "./types";
import { dict, pick, tr } from "./i18n";

export type PkMode = "carried" | "registered";

export interface Component {
  scheme: string;
  pk: PkMode;
}

export interface Controls {
  primary: Component;
  /** Second scheme of a hybrid signature (e.g. Ed25519 + Falcon-512). */
  secondary: Component | null;
  signers: number;
  /** `null`: the simple-transfer message of params/solana.toml. */
  messageBytes: number | null;
  tps: number;
  retentionDays: number;
  validators: number;
  /** See `qcOptions`: `bls:compressed`, `individual:falcon-512`, `agg:lemur`… */
  qc: string;
  profile: string;
  /** Hardware overrides; `null` keeps the profile's labelled value. */
  cores: number | null;
  linkBps: number | null;
  diskBytes: number | null;
}

// ---- catalog --------------------------------------------------------------

export interface SchemeInfo {
  id: string;
  label: string;
  post_quantum: boolean;
}
export interface AggInfo {
  id: string;
  label: string;
  label_en?: string;
  family: "sync_lattice_multisig" | "proof";
}
export interface Catalog {
  schemes: Record<string, SchemeInfo>;
  consensus: { aggregations: Record<string, AggInfo> };
  hardware: Record<string, { id: string; label: string; label_en?: string }>;
}

export interface QcOption {
  key: string;
  label: string;
  group: string;
  spec: Json;
}

const FAMILY_TEXT = dict<AggInfo["family"]>({
  sync_lattice_multisig: ["Multi-signature synchronisée", "Synchronized multi-signature"],
  proof: ["Agrégation par preuve", "Proof-based aggregation"],
});

/** Every certificate the model knows, as a flat list for one selector. */
export function qcOptions(cat: Catalog): QcOption[] {
  const schemes = Object.values(cat.schemes);
  return [
    { key: "bls:compressed", label: tr("BLS, encodage compressé", "BLS, compressed encoding"), group: tr("BLS (référence pré-quantique)", "BLS (pre-quantum reference)"), spec: { family: "bls", encoding: "compressed" } },
    { key: "bls:uncompressed", label: tr("BLS, encodage non compressé", "BLS, uncompressed encoding"), group: tr("BLS (référence pré-quantique)", "BLS (pre-quantum reference)"), spec: { family: "bls", encoding: "uncompressed" } },
    ...schemes.map((s) => ({ key: `individual:${s.id}`, label: `${s.label}, ${tr("signatures individuelles", "individual signatures")}`, group: tr("Sans agrégation", "No aggregation"), spec: { family: "individual", scheme: s.id } })),
    ...Object.values(cat.consensus.aggregations).map((a) => ({ key: `agg:${a.id}`, label: pick(a.label, a.label_en), group: FAMILY_TEXT[a.family], spec: { family: a.family, construction: a.id } })),
    ...schemes.map((s) => ({ key: `certificateless:${s.id}`, label: `${s.label}, ${tr("sans certificat (votes tous-vers-tous)", "no certificate (all-to-all votes)")}`, group: tr("Sans certificat", "No certificate"), spec: { family: "certificateless", scheme: s.id } })),
  ];
}

// ---- request --------------------------------------------------------------

export function buildRequest(c: Controls, cat: Catalog, apiVersion: number): Json {
  const qc = qcOptions(cat).find((o) => o.key === c.qc);
  if (qc === undefined) throw new CoreError("request", tr(`certificat inconnu : ${c.qc}`, `unknown certificate: ${c.qc}`));
  const comps = c.secondary === null ? [c.primary] : [c.secondary, c.primary];
  const hardware: { [k: string]: Json } = { profile: c.profile };
  if (c.cores !== null) hardware["cores"] = c.cores;
  if (c.linkBps !== null) hardware["link_bps"] = c.linkBps;
  if (c.diskBytes !== null) hardware["ledger_disk_bytes"] = c.diskBytes;
  return {
    api_version: apiVersion,
    tx: {
      signers: c.signers,
      ...(c.messageBytes === null ? {} : { message_bytes: c.messageBytes }),
      signature: comps.map((x) => ({ scheme: x.scheme, pk: x.pk })),
    },
    tps: c.tps,
    retention_days: c.retentionDays,
    validators: c.validators,
    qc: qc.spec,
    hardware,
  };
}

const num = (v: Json | undefined, fallback: number): number =>
  typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : fallback;

/** Controls from a frozen request (reference scenarios as presets). */
export function fromRequest(req: Json): Controls {
  const sig = (pointer(req, "/tx/signature") ?? []) as Array<{ scheme: string; pk?: PkMode }>;
  const comp = (x: { scheme: string; pk?: PkMode }): Component => ({ scheme: x.scheme, pk: x.pk ?? "carried" });
  const last = sig.at(-1);
  const qc = (pointer(req, "/qc") ?? {}) as Record<string, string>;
  const key =
    qc["family"] === "bls"
      ? `bls:${qc["encoding"] ?? "compressed"}`
      : qc["family"] === "individual" || qc["family"] === "certificateless"
        ? `${qc["family"]}:${qc["scheme"] ?? ""}`
        : `agg:${qc["construction"] ?? ""}`;
  const hw = (name: string): number | null => {
    const v = pointer(req, `/hardware/${name}`);
    return v === undefined ? null : num(v, NaN); // NaN, never 0: the form then reports it
  };
  return {
    primary: last === undefined ? { scheme: "ed25519", pk: "carried" } : comp(last),
    secondary: sig.length > 1 && sig[0] !== undefined ? comp(sig[0]) : null,
    signers: num(pointer(req, "/tx/signers"), 1),
    messageBytes: pointer(req, "/tx/message_bytes") === undefined ? null : num(pointer(req, "/tx/message_bytes"), NaN),
    tps: num(pointer(req, "/tps"), 3000),
    retentionDays: num(pointer(req, "/retention_days"), 2),
    validators: num(pointer(req, "/validators"), 1000),
    qc: key,
    profile: String(pointer(req, "/hardware/profile") ?? "reference"),
    cores: hw("cores"),
    linkBps: hw("link_bps"),
    diskBytes: hw("ledger_disk_bytes"),
  };
}

// ---- sweeps for the charts ------------------------------------------------

/** Log-spaced integer inputs, 4 per decade, from `lo` to `hi` included. */
export function logGrid(lo: number, hi: number): number[] {
  const out = new Set<number>();
  for (let e = Math.log10(lo); e <= Math.log10(hi) + 1e-9; e += 0.25) out.add(Math.round(10 ** e));
  out.add(hi);
  return [...out].sort((a, b) => a - b);
}

export interface QcPoint {
  series: string;
  n: number;
  bytes: number;
  basis: string;
  trace: Trace;
}

/** Certificate size as a function of `n`, for the given options. */
export function qcSweep(core: Core, base: Json, options: QcOption[], grid: number[]): QcPoint[] {
  const out: QcPoint[] = [];
  for (const o of options) {
    for (const n of grid) {
      const r = core.evaluate({ ...(base as object), validators: n, qc: o.spec } as Json);
      out.push({
        series: o.label,
        n,
        bytes: num(pointer(r, "/qc/total_bytes"), NaN),
        basis: String(pointer(r, "/qc/basis")),
        trace: pointer(r, "/qc/trace") as unknown as Trace,
      });
    }
  }
  return out;
}

export type Constraint = "network" | "disk" | "cpu";
export const CONSTRAINT_TEXT = dict<Constraint>({ network: ["réseau", "network"], disk: ["disque", "disk"], cpu: ["CPU", "CPU"] });

export interface SatRow {
  scheme: string;
  constraint: Constraint;
  /** `null` with status `unknown` (no labelled figure) or `unbounded`. */
  maxTps: number | null;
  status: string;
  limiting: boolean;
  trace: Trace;
}

/** Saturation frontier per scheme, current settings otherwise unchanged. */
export function saturationByScheme(core: Core, base: Json, schemes: SchemeInfo[], pk: PkMode): SatRow[] {
  const rows: SatRow[] = [];
  for (const s of schemes) {
    const req = { ...(base as object), tx: { ...(pointer(base, "/tx") as object), signature: [{ scheme: s.id, pk }] } } as Json;
    let r: Json;
    try {
      r = core.evaluate(req);
    } catch {
      continue; // e.g. too many signatures for this scheme: shown nowhere rather than invented
    }
    const limiting = pointer(r, "/saturation/limiting");
    for (const c of ["network", "disk", "cpu"] as const) {
      const status = String(pointer(r, `/saturation/${c}/status`));
      const v = pointer(r, `/saturation/${c}/max_tps`);
      rows.push({
        scheme: s.label,
        constraint: c,
        maxTps: v === undefined || v === null ? null : num(v, NaN),
        status,
        limiting: limiting === c,
        trace: pointer(r, "/saturation/trace") as unknown as Trace,
      });
    }
  }
  return rows;
}

export interface LoadPoint {
  series: string;
  tps: number;
  bandwidthBytesPerS: number;
  ledgerBytes: number;
  bandwidthTrace: Trace;
  ledgerTrace: Trace;
}

/** Bandwidth and ledger as functions of TPS, per scheme. */
export function loadSweep(core: Core, base: Json, schemes: SchemeInfo[], pk: PkMode, grid: number[]): LoadPoint[] {
  const out: LoadPoint[] = [];
  for (const s of schemes) {
    for (const tps of grid) {
      const req = { ...(base as object), tps, tx: { ...(pointer(base, "/tx") as object), signature: [{ scheme: s.id, pk }] } } as Json;
      try {
        const r = core.evaluate(req);
        out.push({
          series: s.label,
          tps,
          bandwidthBytesPerS: num(pointer(r, "/bandwidth/tx_bytes_per_s"), NaN),
          ledgerBytes: num(pointer(r, "/ledger/bytes"), NaN),
          bandwidthTrace: pointer(r, "/bandwidth/trace") as unknown as Trace,
          ledgerTrace: pointer(r, "/ledger/trace") as unknown as Trace,
        });
      } catch {
        break;
      }
    }
  }
  return out;
}

export type { Int };
