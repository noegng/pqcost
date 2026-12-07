import { expect, test } from "vitest";
import { dict, lang, pick, setLang, tr } from "./i18n";

test("French by default; tr, pick and dict follow the chosen language", () => {
  expect(lang()).toBe("fr");
  const d = dict({ a: ["Comptes", "Accounts"] });
  expect(tr("lu", "read")).toBe("lu");
  expect(d.a).toBe("Comptes");
  setLang("en");
  try {
    expect(tr("lu", "read")).toBe("read");
    expect(d.a).toBe("Accounts");
    expect(pick("Titre", "Title")).toBe("Title");
    // No English text in the data: the French one is shown, never nothing.
    expect(pick("Titre", undefined)).toBe("Titre");
    expect(pick("Titre", "")).toBe("Titre");
  } finally {
    setLang("fr");
  }
});
