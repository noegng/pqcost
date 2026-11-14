// JSON parsing without silent precision loss (plan D5).
//
// The core emits byte counts as JSON integers that may exceed 2^53. With the
// reviver's source-text access (ES2025), unsafe integers become `bigint`.
// Without it, an unsafe integer is an error rather than a wrong number.

import type { Json } from "./types";

type Reviver = (this: unknown, key: string, value: unknown, context?: { source?: string }) => unknown;
const parse = JSON.parse as (text: string, reviver: Reviver) => unknown;

const INTEGER = /^-?\d+$/;

export class PrecisionError extends Error {}

export function parseJson(text: string): Json {
  return parse(text, (_key, value, context) => {
    if (typeof value !== "number" || Number.isSafeInteger(value)) return value;
    const source = context?.source;
    if (source === undefined) {
      if (Number.isInteger(value)) {
        throw new PrecisionError(
          "integer beyond 2^53 and no JSON source access in this browser: refusing a rounded value",
        );
      }
      return value;
    }
    return INTEGER.test(source) ? BigInt(source) : value;
  }) as Json;
}

/** Reads a JSON pointer (RFC 6901) in a parsed value. */
export function pointer(value: Json, path: string): Json | undefined {
  if (path === "") return value;
  let cur: Json | undefined = value;
  for (const raw of path.split("/").slice(1)) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (cur === null || typeof cur !== "object") return undefined;
    cur = Array.isArray(cur) ? cur[Number(key)] : cur[key];
  }
  return cur;
}

// Bigints are first written as a marked string, then unquoted. JSON.stringify
// escapes the NUL of the marker as `\u0000`, so only a string made entirely
// of the marker could collide; requests never contain NUL characters.
const BIG = "\u0000bigint:";
const BIG_QUOTED = /"\\u0000bigint:(-?\d+)"/g;

/** `JSON.stringify` that writes bigints as exact JSON integers. */
export function stringifyJson(value: Json): string {
  return JSON.stringify(value, (_k, x: unknown) =>
    typeof x === "bigint" ? `${BIG}${x.toString()}` : x,
  ).replace(BIG_QUOTED, "$1");
}
