// Labels and display rules for the model fields shown on the pages.
// Presentation only: values come from pqcost-core untouched.

import { byteUnit, formatBytes, formatDecimal, formatDuration, formatInt } from "./format";
import { tr } from "./i18n";
import { pointer } from "./json";
import type { Json, Trace } from "./types";

export type Tone = "good" | "bad" | "warn" | "neutral";

export interface Shown {
  text: string;
  tone: Tone;
}

/** A label may need the result: transaction limits come from params/
 * through the core (`limit_bytes`), never from the UI. Labels are functions
 * so that they follow the current language. */
type Label = (result: Json | undefined) => string;

interface Field {
  label: Label;
  show: (v: Json, mode?: "exact" | "compact") => Shown;
}

const neutral = (text: string): Shown => ({ text, tone: "neutral" });
const isInt = (v: Json | undefined): v is number | bigint =>
  (typeof v === "number" && Number.isInteger(v)) || typeof v === "bigint";

const bytes: Field["show"] = (v, mode) => (isInt(v) ? neutral(formatBytes(v, mode)) : missing(v));
const count = (v: Json): Shown => (isInt(v) ? neutral(formatInt(v)) : missing(v));
const tps = (v: Json): Shown => (isInt(v) ? neutral(`${formatInt(v)} TPS`) : missing(v));
const duration = (v: Json): Shown => (isInt(v) ? neutral(formatDuration(v)) : missing(v));
const margin = (v: Json): Shown =>
  isInt(v) ? { text: `${Number(v) >= 0 ? "+" : ""}${formatInt(v)} ${byteUnit()}`, tone: Number(v) >= 0 ? "good" : "bad" } : missing(v);
const fits = (v: Json): Shown =>
  v === true ? { text: tr("tient", "fits"), tone: "good" } : v === false ? { text: tr("ne tient pas", "does not fit"), tone: "bad" } : missing(v);
const known = (v: Json): Shown =>
  v === true ? { text: tr("connue", "known"), tone: "good" } : v === false ? { text: tr("inconnue (non publiée)", "unknown (not published)"), tone: "warn" } : missing(v);

const BASIS: Record<string, () => Shown> = {
  formula: () => neutral(tr("formule", "formula")),
  published_point: () => neutral(tr("point publié", "published point")),
  interpolated: () => neutral(tr("interpolé", "interpolated")),
  upper_bound: () => ({ text: tr("borne supérieure (sous le plus petit point publié)", "upper bound (below the smallest published point)"), tone: "warn" }),
  beyond_published_range: () => ({ text: tr("au-delà des points publiés", "beyond the published points"), tone: "warn" }),
};
const basis = (v: Json): Shown => (typeof v === "string" ? (BASIS[v]?.() ?? neutral(v)) : missing(v));

/** `null` from the core means "not applicable" or "unknown": never zero. */
function missing(v: Json): Shown {
  if (v === null) return { text: "—", tone: "warn" };
  return neutral(String(v));
}

/** Per-plan fields of the migration model, under /legacy and /v1. */
function planField(limit: string): Record<string, Field> {
  const p = `/${limit}`;
  const l = (r: Json | undefined) => limitText(r, `/${limit}/limit_bytes`);
  return {
    [`${p}/txs_per_account`]: { label: (r) => `${tr("Transactions par compte", "Transactions per account")} (${l(r)})`, show: (v) => (v === null ? { text: tr("impossible : la partie fixe remplit le paquet", "impossible: the fixed part fills the packet"), tone: "bad" } : count(v)) },
    [`${p}/duration_s`]: { label: (r) => `${tr("Durée minimale", "Minimum duration")} (${l(r)})`, show: (v) => (v === null ? { text: "impossible", tone: "bad" } : duration(v)) },
    [`${p}/ledger_bytes`]: { label: (r) => `${tr("Ajout au ledger", "Added to the ledger")} (${l(r)})`, show: (v, mode) => (v === null ? { text: "impossible", tone: "bad" } : bytes(v, mode)) },
    [`${p}/total_bytes`]: { label: (r) => `${tr("Octets au total", "Total bytes")} (${l(r)})`, show: bytes },
  };
}

export const FIELDS: Record<string, Field> = {
  "/tx/total_bytes": { label: () => tr("Taille de la transaction", "Transaction size"), show: bytes },
  "/tx/legacy/fits": { label: (r) => `${tr("Limite", "Limit")} ${limitText(r, "/tx/legacy/limit_bytes")}`, show: fits },
  "/tx/v1/fits": { label: (r) => `${tr("Limite", "Limit")} ${limitText(r, "/tx/v1/limit_bytes")}`, show: fits },
  "/tx/legacy/margin_bytes": { label: (r) => `${tr("Marge sous", "Margin under")} ${limitText(r, "/tx/legacy/limit_bytes")}`, show: margin },
  "/tx/v1/margin_bytes": { label: (r) => `${tr("Marge sous", "Margin under")} ${limitText(r, "/tx/v1/limit_bytes")}`, show: margin },
  "/ledger/bytes": { label: () => tr("Ledger sur la période", "Ledger over the period"), show: bytes },
  "/bandwidth/tx_bytes_per_s": { label: () => tr("Débit entrant", "Incoming throughput"), show: (v) => (isInt(v) ? neutral(`${formatBytes(v)}/s`) : missing(v)) },
  "/saturation/disk/max_tps": { label: () => tr("TPS max. (disque)", "Max TPS (disk)"), show: tps },
  "/saturation/network/max_tps": { label: () => tr("TPS max. (réseau)", "Max TPS (network)"), show: tps },
  "/saturation/cpu/max_tps": { label: () => tr("TPS max. (CPU)", "Max TPS (CPU)"), show: tps },
  "/saturation/max_tps": { label: () => tr("TPS max.", "Max TPS"), show: tps },
  "/qc/total_bytes": { label: () => tr("Taille du certificat", "Certificate size"), show: bytes },
  "/qc/basis": { label: () => tr("Base du calcul", "Basis of the figure"), show: basis },
  "/tx/auth_bytes": { label: () => tr("Dont authentification (signatures et clés)", "Of which authentication (signatures and keys)"), show: bytes },
  "/bandwidth/auth_bytes_per_s": { label: () => tr("Dont signatures et clés", "Of which signatures and keys"), show: (v) => (isInt(v) ? neutral(`${formatBytes(v)}/s`) : missing(v)) },
  "/ledger/bytes_per_day": { label: () => tr("Ledger par jour", "Ledger per day"), show: bytes },
  "/cpu/verify_ns_per_tx": { label: () => tr("Vérification par transaction", "Verification per transaction"), show: (v) => (v === null ? { text: tr("inconnue (temps non publié)", "unknown (time not published)"), tone: "warn" } : isInt(v) ? neutral(`${formatInt(v)} ns`) : missing(v)) },
  "/bandwidth/tx_bits_per_s": { label: () => tr("Débit entrant (bits/s)", "Incoming throughput (bits/s)"), show: (v) => (isInt(v) ? neutral(`${formatInt(v)} bit/s`) : missing(v)) },
  "/cpu/core_ns_per_s": { label: () => tr("Temps de cœur par seconde", "Core time per second"), show: (v) => (v === null ? { text: tr("inconnu", "unknown"), tone: "warn" } : isInt(v) ? neutral(`${formatInt(v)} ns/s`) : missing(v)) },
  "/cpu/cores_busy": { label: () => tr("Cœurs occupés à vérifier", "Cores busy verifying"), show: (v) => (v === null ? { text: tr("inconnu", "unknown"), tone: "warn" } : typeof v === "number" ? neutral(formatDecimal(v, 3)) : missing(v)) },
  "/qc/quorum": { label: () => tr("Quorum (signataires)", "Quorum (signers)"), show: count },
  "/qc/certificate_bytes": { label: () => tr("Dont certificat", "Of which certificate"), show: bytes },
  "/qc/bitmap_bytes": { label: () => tr("Dont bitmap des signataires", "Of which signer bitmap"), show: bytes },
  "/qc/msgs/votes_per_node": { label: () => tr("Votes reçus par nœud", "Votes received per node"), show: count },
  "/qc/msgs/vote_bytes_per_node": { label: () => tr("Votes reçus par nœud (octets)", "Votes received per node (bytes)"), show: bytes },
  "/qc/msgs/votes_network": { label: () => tr("Messages de vote sur le réseau", "Vote messages on the network"), show: count },
  "/saturation/limiting": { label: () => tr("Facteur limitant", "Limiting factor"), show: (v) => (v === null ? { text: tr("aucun", "none"), tone: "neutral" } : neutral(({ network: tr("réseau", "network"), disk: tr("disque", "disk"), cpu: "CPU" } as Record<string, string>)[String(v)] ?? String(v))) },
  "/saturation/incomplete": { label: () => tr("Frontière complète", "Complete frontier"), show: (v) => (v === true ? { text: tr("non : une contrainte est inconnue, le TPS max. est une borne", "no: a constraint is unknown, the max TPS is a bound"), tone: "warn" } : v === false ? { text: tr("oui", "yes"), tone: "good" } : missing(v)) },
  "/payload_bytes_per_account": { label: () => tr("À publier par compte", "To publish per account"), show: bytes },
  "/cpu_complete": { label: () => tr("Coût de vérification", "Verification cost"), show: known },
  ...planField("legacy"),
  ...planField("v1"),
};

/** "1232 o (legacy)" from the result itself; the format name, never a number. */
export function limitText(result: Json | undefined, path: string): string {
  const v = result === undefined ? undefined : pointer(result, path);
  const name = path.includes("legacy") ? "legacy" : "v1";
  return isInt(v) ? `${formatInt(v)} ${byteUnit()} (${name})` : `${tr("limite", "limit")} ${name}`;
}

export function fieldLabel(path: string, result?: Json): string {
  const l = FIELDS[path]?.label;
  return l === undefined ? path : l(result);
}

export function showField(path: string, value: Json | undefined, mode: "exact" | "compact" = "exact"): Shown {
  if (value === undefined) return { text: tr("absent", "missing"), tone: "warn" };
  const f = FIELDS[path];
  return f === undefined ? neutral(String(value)) : f.show(value, mode);
}

/** The trace a value depends on: its section's, else the result's. */
export function traceFor(result: Json, path: string): Trace | undefined {
  const section = path.split("/")[1];
  const t = (section !== undefined ? pointer(result, `/${section}/trace`) : undefined) ?? pointer(result, "/trace");
  return t as unknown as Trace | undefined;
}
