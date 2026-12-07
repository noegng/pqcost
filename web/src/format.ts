// Display formatting only (French locale). No model computation here.

import type { Int } from "./types";

const nf = new Intl.NumberFormat("fr-FR");
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** Exact integer with French digit grouping. */
export function formatInt(v: Int): string {
  return nf.format(v);
}

// Decimal units, as in params/ (KB = 1000 bytes).
const BYTE_UNITS = ["o", "ko", "Mo", "Go", "To", "Po", "Eo"] as const;

/** Bytes: exact below 10 000, otherwise a decimal unit plus the exact value. */
export function formatBytes(v: Int): string {
  const n = Number(v);
  if (Math.abs(n) < 10_000) return `${formatInt(v)} o`;
  let i = 0;
  let x = Math.abs(n);
  while (x >= 1000 && i < BYTE_UNITS.length - 1) {
    x /= 1000;
    i += 1;
  }
  const sign = n < 0 ? "-" : "";
  return `${sign}${nf2.format(x)} ${BYTE_UNITS[i]} (${formatInt(v)} o)`;
}

/** Durations given in seconds by the core. */
export function formatDuration(seconds: Int): string {
  const s = Number(seconds);
  if (s < 120) return `${formatInt(seconds)} s`;
  if (s < 3600) return `${nf1.format(s / 60)} min`;
  if (s < 2 * 86_400) return `${nf1.format(s / 3600)} h`;
  return `${nf1.format(s / 86_400)} jours`;
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** `YYYY-MM-DD` → « 3 décembre 2026 », `YYYY-MM` → « décembre 2026 ». */
export function formatDate(d: string): string {
  const [y, m, day] = d.split("-");
  const month = MONTHS[Number(m) - 1];
  if (y === undefined || month === undefined) return d;
  return day === undefined ? `${month} ${y}` : `${Number(day)} ${month} ${y}`;
}
