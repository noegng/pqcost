import { expect, test } from "vitest";
import { badgeModel, paramBadgeModel } from "./provenance";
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
  expect(m.text).toBe("assumption · à vérifier");
  expect(m.sources.map((s) => s.id)).toEqual([falconSig.id, fanout.id]);
  expect(m.sources[0]?.url).toBe("https://falcon-sign.info/");
  expect(m.sources[1]?.url).toBeUndefined();
  expect(m.sources[1]?.toVerify).toBe(true);
});

test("a value without parameters is labelled as user input", () => {
  const m = badgeModel({ weakest: null, to_verify: false, params: [] });
  expect(m.kind).toBe("input");
  expect(m.text).toBe("input");
});

test("a verified parameter has no to_verify mark", () => {
  const m = paramBadgeModel(falconSig);
  expect(m.text).toBe("spec");
  expect(m.toVerify).toBe(false);
  expect(m.sources[0]?.value).toBe("666 o");
});
