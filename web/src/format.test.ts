import { expect, test } from "vitest";
import { formatBytes, formatDate, formatDeviation, formatDuration, formatFactor, formatInt, formatNs } from "./format";
import { setLang } from "./i18n";

// Intl uses a narrow no-break space as the French group separator.
const sp = (s: string) => s.replace(/[  ]/g, " ");

test("integers keep every digit, including bigints", () => {
  expect(sp(formatInt(444347))).toBe("444 347");
  expect(sp(formatInt(18446744073709551615n))).toBe("18 446 744 073 709 551 615");
});

test("bytes: exact when small, decimal unit plus exact value otherwise", () => {
  expect(formatBytes(423257000000, "compact")).toBe("423,26 Go");
  expect(sp(formatBytes(1714))).toBe("1 714 o");
  expect(sp(formatBytes(-482))).toBe("-482 o");
  expect(sp(formatBytes(444347))).toBe("444,35 ko (444 347 o)");
  expect(sp(formatBytes(423257000000))).toBe("423,26 Go (423 257 000 000 o)");
});

test("durations", () => {
  expect(formatDuration(45)).toBe("45 s");
  expect(formatDuration(6284)).toBe("1,7 h");
  expect(formatDuration(346667)).toBe("4 jours");
  expect(formatDuration(1316667)).toBe("15,2 jours");
});

test("dates in French, day or month precision", () => {
  expect(formatDate("2027-03-31")).toBe("31 mars 2027");
  expect(formatDate("2026-12-01")).toBe("1 décembre 2026");
  expect(formatDate("2027-12")).toBe("décembre 2027");
});

test("English: grouping, byte units, days and dates follow the language", () => {
  setLang("en");
  try {
    expect(formatInt(444347)).toBe("444,347");
    expect(formatBytes(7720767000000, "compact")).toBe("7.72 TB");
    expect(formatBytes(1714)).toBe("1,714 B");
    expect(formatBytes(444347)).toBe("444.35 kB (444,347 B)");
    expect(formatDuration(1316667)).toBe("15.2 days");
    expect(formatDate("2027-03-31")).toBe("March 31, 2027");
    expect(formatDate("2027-12")).toBe("December 2027");
  } finally {
    setLang("fr");
  }
});

test("durations, factors and deviations", () => {
  setLang("fr");
  expect(formatNs(950)).toBe("950 ns");
  expect(formatNs(38_963)).toBe("39,0 µs");
  expect(formatNs(26_010)).toBe("26,0 µs");
  expect(formatNs(555_815_300)).toBe("555,8 ms");
  expect(formatFactor(250)).toBe("0,25×");
  expect(formatFactor(2672)).toBe("2,67×");
  expect(formatDeviation(-26)).toBe("−2,6 %");
  expect(formatDeviation(1672)).toBe("+167 %");
  setLang("en");
  expect(formatNs(38_963)).toBe("39.0 µs");
  expect(formatDeviation(-26)).toBe("−2.6%");
});
