// Labels and display rules for the model fields shown on the pages.
// Presentation only: values come from pqcost-core untouched.

import { formatBytes, formatDuration, formatInt } from "./format";
import { pointer } from "./json";
import type { Json, Trace } from "./types";

export type Tone = "good" | "bad" | "warn" | "neutral";

export interface Shown {
  text: string;
  tone: Tone;
}

interface Field {
  label: string;
  show: (v: Json) => Shown;
}

const neutral = (text: string): Shown => ({ text, tone: "neutral" });
const isInt = (v: Json): v is number | bigint =>
  (typeof v === "number" && Number.isInteger(v)) || typeof v === "bigint";

const bytes = (v: Json): Shown => (isInt(v) ? neutral(formatBytes(v)) : missing(v));
const count = (v: Json): Shown => (isInt(v) ? neutral(formatInt(v)) : missing(v));
const tps = (v: Json): Shown => (isInt(v) ? neutral(`${formatInt(v)} TPS`) : missing(v));
const duration = (v: Json): Shown => (isInt(v) ? neutral(formatDuration(v)) : missing(v));
const margin = (v: Json): Shown =>
  isInt(v) ? { text: `${Number(v) >= 0 ? "+" : ""}${formatInt(v)} o`, tone: Number(v) >= 0 ? "good" : "bad" } : missing(v);
const fits = (v: Json): Shown =>
  v === true ? { text: "tient", tone: "good" } : v === false ? { text: "ne tient pas", tone: "bad" } : missing(v);
const known = (v: Json): Shown =>
  v === true ? { text: "connue", tone: "good" } : v === false ? { text: "inconnue (non publiée)", tone: "warn" } : missing(v);

const BASIS: Record<string, Shown> = {
  formula: neutral("formule"),
  published_point: neutral("point publié"),
  interpolated: neutral("interpolé"),
  upper_bound: { text: "borne supérieure (sous le plus petit point publié)", tone: "warn" },
  beyond_published_range: { text: "au-delà des points publiés", tone: "warn" },
};
const basis = (v: Json): Shown => (typeof v === "string" ? (BASIS[v] ?? neutral(v)) : missing(v));

/** `null` from the core means "not applicable" or "unknown": never zero. */
function missing(v: Json): Shown {
  if (v === null) return { text: "—", tone: "warn" };
  return neutral(String(v));
}

/** Per-plan fields of the migration model, under /legacy and /v1. */
function planField(limit: string, what: string): Record<string, Field> {
  const p = `/${limit}`;
  const l = limit === "legacy" ? "1232 o" : "4096 o";
  return {
    [`${p}/txs_per_account`]: { label: `Transactions par compte (${l})`, show: (v) => (v === null ? { text: "impossible : la partie fixe remplit le paquet", tone: "bad" } : count(v)) },
    [`${p}/duration_s`]: { label: `Durée minimale (${l})`, show: (v) => (v === null ? { text: "impossible", tone: "bad" } : duration(v)) },
    [`${p}/ledger_bytes`]: { label: `Ajout au ledger (${l})`, show: (v) => (v === null ? { text: "impossible", tone: "bad" } : bytes(v)) },
    [`${p}/total_bytes`]: { label: `${what} (${l})`, show: bytes },
  };
}

export const FIELDS: Record<string, Field> = {
  "/tx/total_bytes": { label: "Taille de la transaction", show: bytes },
  "/tx/legacy/fits": { label: "Limite 1232 o", show: fits },
  "/tx/v1/fits": { label: "Limite 4096 o", show: fits },
  "/tx/legacy/margin_bytes": { label: "Marge sous 1232 o", show: margin },
  "/tx/v1/margin_bytes": { label: "Marge sous 4096 o", show: margin },
  "/ledger/bytes": { label: "Ledger sur la période", show: bytes },
  "/bandwidth/tx_bytes_per_s": { label: "Débit entrant", show: (v) => (isInt(v) ? neutral(`${formatBytes(v)}/s`) : missing(v)) },
  "/saturation/disk/max_tps": { label: "TPS max. (disque)", show: tps },
  "/saturation/network/max_tps": { label: "TPS max. (réseau)", show: tps },
  "/saturation/cpu/max_tps": { label: "TPS max. (CPU)", show: tps },
  "/saturation/max_tps": { label: "TPS max.", show: tps },
  "/qc/total_bytes": { label: "Taille du certificat", show: bytes },
  "/qc/basis": { label: "Base du calcul", show: basis },
  "/tx/auth_bytes": { label: "Dont authentification (signatures et clés)", show: bytes },
  "/bandwidth/auth_bytes_per_s": { label: "Dont signatures et clés", show: (v) => (isInt(v) ? neutral(`${formatBytes(v)}/s`) : missing(v)) },
  "/ledger/bytes_per_day": { label: "Ledger par jour", show: bytes },
  "/cpu/verify_ns_per_tx": { label: "Vérification par transaction", show: (v) => (v === null ? { text: "inconnue (temps non publié)", tone: "warn" } : isInt(v) ? neutral(`${formatInt(v)} ns`) : missing(v)) },
  "/bandwidth/tx_bits_per_s": { label: "Débit entrant (bits/s)", show: (v) => (isInt(v) ? neutral(`${formatInt(v)} bit/s`) : missing(v)) },
  "/cpu/core_ns_per_s": { label: "Temps de cœur par seconde", show: (v) => (v === null ? { text: "inconnu", tone: "warn" } : isInt(v) ? neutral(`${formatInt(v)} ns/s`) : missing(v)) },
  "/cpu/cores_busy": { label: "Cœurs occupés à vérifier", show: (v) => (v === null ? { text: "inconnu", tone: "warn" } : typeof v === "number" ? neutral(new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(v)) : missing(v)) },
  "/qc/quorum": { label: "Quorum (signataires)", show: count },
  "/qc/certificate_bytes": { label: "Dont certificat", show: bytes },
  "/qc/bitmap_bytes": { label: "Dont bitmap des signataires", show: bytes },
  "/qc/msgs/vote_bytes_per_node": { label: "Votes reçus par nœud (octets)", show: bytes },
  "/qc/msgs/votes_network": { label: "Messages de vote sur le réseau", show: count },
  "/saturation/limiting": { label: "Facteur limitant", show: (v) => (v === null ? { text: "aucun", tone: "neutral" } : neutral(({ network: "réseau", disk: "disque", cpu: "CPU" } as Record<string, string>)[String(v)] ?? String(v))) },
  "/saturation/incomplete": { label: "Frontière complète", show: (v) => (v === true ? { text: "non : une contrainte est inconnue, le TPS max. est une borne", tone: "warn" } : v === false ? { text: "oui", tone: "good" } : missing(v)) },
  "/payload_bytes_per_account": { label: "À publier par compte", show: bytes },
  "/cpu_complete": { label: "Coût de vérification", show: known },
  ...planField("legacy", "Octets au total"),
  ...planField("v1", "Octets au total"),
};

export function fieldLabel(path: string): string {
  return FIELDS[path]?.label ?? path;
}

export function showField(path: string, value: Json | undefined): Shown {
  if (value === undefined) return { text: "absent", tone: "warn" };
  const f = FIELDS[path];
  return f === undefined ? neutral(String(value)) : f.show(value);
}

/** The trace a value depends on: its section's, else the result's. */
export function traceFor(result: Json, path: string): Trace | undefined {
  const section = path.split("/")[1];
  const t = (section !== undefined ? pointer(result, `/${section}/trace`) : undefined) ?? pointer(result, "/trace");
  return t as unknown as Trace | undefined;
}
