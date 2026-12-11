import { tr } from "./i18n";
// The only door to the model: pqcost-core compiled to WebAssembly (plan D1).
// Every number shown by the dashboard comes through here.

import init, * as wasm from "./wasm/pqcost_wasm.js";
import { parseJson, stringifyJson } from "./json";
import type { AggValidation, Envelope, Json, ProtocolState, ReplayResult, Validation } from "./types";

/** Request/response shape this dashboard was written for. */
export const EXPECTED_API_VERSION = 1;

export class CoreError extends Error {
  constructor(
    readonly kind: string,
    message: string,
  ) {
    super(message);
  }
}

type Bindings = Pick<typeof wasm, "apiVersion" | "evaluate" | "migration" | "replay" | "validation" | "aggregation_validation" | "catalog" | "state">;

function unwrap<T>(raw: string): T {
  const env = parseJson(raw) as unknown as Envelope<T>;
  if (!env.ok) throw new CoreError(env.error.kind, env.error.message);
  return env.result;
}

export interface Core {
  evaluate(request: Json): Json;
  migration(request: Json): Json;
  replay(request: Json): ReplayResult;
  validation(request: Json): Validation;
  aggregationValidation(request: Json): AggValidation;
  catalog(): Json;
  state(): ProtocolState;
}

/** Wraps initialised bindings; checks the API version once. */
export function makeCore(b: Bindings): Core {
  const version = b.apiVersion();
  if (version !== EXPECTED_API_VERSION) {
    throw new CoreError(
      "api_version",
      tr(`Version de l’API du modèle : ${version}. Version attendue : ${EXPECTED_API_VERSION}.`, `Model API version ${version}. Expected version ${EXPECTED_API_VERSION}.`),
    );
  }
  let state: ProtocolState | undefined;
  return {
    evaluate: (req) => unwrap<Json>(b.evaluate(stringifyJson(req))),
    migration: (req) => unwrap<Json>(b.migration(stringifyJson(req))),
    replay: (req) => unwrap<ReplayResult>(b.replay(stringifyJson(req))),
    validation: (req) => unwrap<Validation>(b.validation(stringifyJson(req))),
    aggregationValidation: (req) => unwrap<AggValidation>(b.aggregation_validation(stringifyJson(req))),
    catalog: () => unwrap<Json>(b.catalog()),
    state: () => (state ??= unwrap<ProtocolState>(b.state())),
  };
}

/** Browser entry: fetches the .wasm emitted by Vite next to the bundle. */
export async function loadCore(): Promise<Core> {
  await init();
  return makeCore(wasm);
}
