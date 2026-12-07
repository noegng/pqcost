// Language of the dashboard: French by default, English on request.
// Presentation only: the model's numbers do not depend on it.

export type Lang = "fr" | "en";

const KEY = "pqcost-lang";

function initial(): Lang {
  if (typeof location === "undefined") return "fr";
  const asked = new URLSearchParams(location.search).get("lang");
  if (asked === "fr" || asked === "en") return asked;
  try {
    return localStorage.getItem(KEY) === "en" ? "en" : "fr";
  } catch {
    return "fr";
  }
}

let current: Lang = initial();

export const lang = (): Lang => current;

export function setLang(l: Lang): void {
  current = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    // Storage may be disabled: the choice then lasts for the visit.
  }
  if (typeof document !== "undefined") document.documentElement.lang = l;
}

/** The French or English text, by the current language. */
export const tr = (fr: string, en: string): string => (current === "en" ? en : fr);

/** A text of the core's data: its English field when present and asked for. */
export const pick = (fr: string, en: string | undefined): string => (current === "en" && en !== undefined && en !== "" ? en : fr);

/** A record whose values follow the current language at each read. */
export function dict<K extends string>(entries: Record<K, readonly [string, string]>): Readonly<Record<K, string>> {
  const out = {} as Record<K, string>;
  for (const k of Object.keys(entries) as K[]) {
    Object.defineProperty(out, k, { enumerable: true, get: () => tr(entries[k][0], entries[k][1]) });
  }
  return out;
}
