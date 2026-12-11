import { expect, test } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { setLang } from "./i18n";
import { parameterNote, badgeModel, mergeTraces, paramBadgeModel } from "./provenance";
import type { Param } from "./types";

const falconSig: Param = {
  id: "schemes.falcon-512.sig_bytes",
  value: 666,
  unit: "bytes",
  provenance: "spec",
  status: "verified",
  source: "https://falcon-sign.info/",
  retrieved: "2026-11-13",
};
const fanout: Param = {
  id: "solana.propagation.fanout_factor_permille",
  value: 1000,
  unit: "permille",
  provenance: "assumption",
  status: "to_verify",
  retrieved: "2026-11-13",
  note: "facteur 1,0",
};

test("a trace shows its weakest provenance and the to_verify flag", () => {
  const m = badgeModel({ weakest: "assumption", to_verify: true, params: [falconSig, fanout] });
  expect(m.kind).toBe("assumption");
  expect(m.text).toBe("hypothèse · à vérifier");
  expect(m.sources.map((s) => s.id)).toEqual([falconSig.id, fanout.id]);
  expect(m.sources[0]?.url).toBe("https://falcon-sign.info/");
  expect(m.sources[1]?.url).toBeUndefined();
  expect(m.sources[1]?.toVerify).toBe(true);
});

test("a value without parameters is labelled as user input", () => {
  const m = badgeModel({ weakest: null, to_verify: false, params: [] });
  expect(m.kind).toBe("input");
  expect(m.text).toBe("saisie");
});

test("a verified parameter has no to_verify mark", () => {
  const m = paramBadgeModel(falconSig);
  expect(m.text).toBe("norme");
  expect(m.toVerify).toBe(false);
  expect(m.sources[0]?.value).toBe("666 o");
});

test("merging traces keeps the weakest label, any to_verify, and each parameter once", () => {
  const spec = { weakest: "spec" as const, to_verify: false, params: [falconSig] };
  const weak = { weakest: "assumption" as const, to_verify: true, params: [falconSig, fanout] };
  const m = mergeTraces([spec, weak, spec]);
  expect(m.weakest).toBe("assumption");
  expect(m.to_verify).toBe(true);
  expect(m.params.map((p) => p.id)).toEqual([falconSig.id, fanout.id]);
  expect(mergeTraces([]).weakest).toBeNull();
});

test("parameter notes have English translations and retain their French originals", () => {
  const params = new URL("../../params/", import.meta.url);
  const notes = readdirSync(params).filter((file) => file.endsWith(".toml")).flatMap((file) => {
    const source = readFileSync(new URL(file, params), "utf8");
    return [...source.matchAll(/^note = "(.+)"$/gm)].map((match) => match[1]!);
  });
  expect(notes.length).toBeGreaterThan(0);
  setLang("en");
  try {
    for (const note of notes) expect(parameterNote(note)).not.toBe(note);
    expect(parameterNote("Médiane de 5 passages (min 7 ns, max 9 ns) après un passage d'échauffement ; Apple M5."))
      .toBe("Median of 5 runs (min 7 ns, max 9 ns) after one warm-up run ; Apple M5.");
    expect(parameterNote("Médiane de 10 échantillons, IC95 [1, 2] ns ; commit du banc abc."))
      .toBe("Median of 10 samples, 95% CI [1, 2] ns ; benchmark commit abc.");
    expect(paramBadgeModel(fanout).text).toBe("assumption · to verify");
  } finally {
    setLang("fr");
  }
  for (const note of notes) expect(parameterNote(note)).toBe(note);
});
