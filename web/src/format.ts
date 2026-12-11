// Display formatting only (French or English). No model computation here.

import { lang, tr } from "./i18n";
import type { Int } from "./types";

const locale = () => (lang() === "en" ? "en-US" : "fr-FR");
const nf = (digits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits });

/** Exact integer with the language's digit grouping. */
export function formatInt(v: Int): string {
  return nf().format(v);
}

/** A decimal number (ratios, cores busy). */
export function formatDecimal(v: number, digits: number): string {
  return nf(digits).format(v);
}

/** Unit of a byte count: « o » in French, « B » in English. */
export const byteUnit = (): string => tr("o", "B");

// Decimal units, as in params/ (KB = 1000 bytes).
const BYTE_UNITS = { fr: ["o", "ko", "Mo", "Go", "To", "Po", "Eo"], en: ["B", "kB", "MB", "GB", "TB", "PB", "EB"] } as const;

/** Bytes: exact below 10 000, otherwise a decimal unit plus the exact value. */
export function formatBytes(v: Int, mode: "exact" | "compact" = "exact"): string {
  const n = Number(v);
  const units = BYTE_UNITS[lang()];
  if (Math.abs(n) < 10_000) return `${formatInt(v)} ${units[0]}`;
  let i = 0;
  let x = Math.abs(n);
  while (x >= 1000 && i < units.length - 1) {
    x /= 1000;
    i += 1;
  }
  const sign = n < 0 ? "-" : "";
  const scaled = `${sign}${nf(2).format(x)} ${units[i]}`;
  return mode === "compact" ? scaled : `${scaled} (${formatInt(v)} ${units[0]})`;
}

/** Durations given in seconds by the core. */
export function formatDuration(seconds: Int): string {
  const s = Number(seconds);
  if (s < 120) return `${formatInt(seconds)} s`;
  if (s < 3600) return `${nf(1).format(s / 60)} min`;
  if (s < 2 * 86_400) return `${nf(1).format(s / 3600)} h`;
  return `${nf(1).format(s / 86_400)} ${tr("jours", "days")}`;
}

const MONTHS = {
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
} as const;

/** `YYYY-MM-DD` → « 3 décembre 2026 » / "December 3, 2026"; `YYYY-MM` → month and year. */
export function formatDate(d: string): string {
  const [y, m, day] = d.split("-");
  const month = MONTHS[lang()][Number(m) - 1];
  if (y === undefined || month === undefined) return d;
  if (day === undefined) return `${month} ${y}`;
  return lang() === "en" ? `${month} ${Number(day)}, ${y}` : `${Number(day)} ${month} ${y}`;
}

/** A duration given in nanoseconds: µs below one millisecond, then ms, s. */
export function formatNs(ns: Int): string {
  const n = Number(ns);
  // One decimal always, so that a median and its interval read alike.
  const one = new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (n < 1_000) return `${formatInt(ns)} ns`;
  if (n < 1_000_000) return `${one.format(n / 1_000)} µs`;
  if (n < 1_000_000_000) return `${one.format(n / 1_000_000)} ms`;
  return `${nf(2).format(n / 1_000_000_000)} s`;
}

/** A per-mille ratio as a factor: 250 → « 0,25× ». */
export function formatFactor(permille: Int): string {
  return `${nf(2).format(Number(permille) / 1000)}×`;
}

/** A signed per-mille deviation: « −2,6 % », « +167 % ». */
export function formatDeviation(permille: Int): string {
  const n = Number(permille) / 10;
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  const space = tr(" ", "");
  return `${sign}${nf(Math.abs(n) < 10 ? 1 : 0).format(Math.abs(n))}${space}%`;
}
