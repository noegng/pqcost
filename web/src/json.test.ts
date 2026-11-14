import { describe, expect, test } from "vitest";
import { parseJson, pointer, stringifyJson } from "./json";

describe("parseJson", () => {
  test("keeps safe integers and floats as numbers", () => {
    expect(parseJson('{"a": 1714, "b": 0.25, "c": -482}')).toEqual({ a: 1714, b: 0.25, c: -482 });
  });

  test("turns integers beyond 2^53 into exact bigints", () => {
    const v = parseJson('{"bytes": 18446744073709551615}') as { bytes: unknown };
    expect(v.bytes).toBe(18446744073709551615n);
  });

  test("2^53 itself is already unsafe", () => {
    const v = parseJson("[9007199254740991, 9007199254740992]") as unknown[];
    expect(v[0]).toBe(9007199254740991);
    expect(v[1]).toBe(9007199254740992n);
  });
});

test("pointer reads nested values, arrays and escapes", () => {
  const v = parseJson('{"tx": {"v1": {"fits": true}}, "a": [10, 20], "x/y": 1}');
  expect(pointer(v, "/tx/v1/fits")).toBe(true);
  expect(pointer(v, "/a/1")).toBe(20);
  expect(pointer(v, "/x~1y")).toBe(1);
  expect(pointer(v, "/tx/nope/fits")).toBeUndefined();
});

test("stringifyJson writes bigints as exact integers and round-trips", () => {
  const v = { tps: 18446744073709551615n, n: 3000, s: "a\u0000bigint:1" };
  const text = stringifyJson(v);
  expect(text).toContain('"tps":18446744073709551615');
  expect(parseJson(text)).toEqual(v);
});
