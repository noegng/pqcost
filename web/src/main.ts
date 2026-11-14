// Skeleton (palier 1, step 4): loads the model, then shows the protocol
// state as a plain list. The real home page comes at step 6.

import { CoreError, loadCore, type Core } from "./core";
import { pointer } from "./json";
import { formatBytes } from "./format";
import { badgeModel, renderBadge, renderClaim } from "./provenance";
import type { Json, Level, Trace } from "./types";

const LEVEL_TEXT: Record<Level, string> = {
  production: "En production",
  implemented: "Implémenté, non activé",
  proposed: "Proposé",
  research: "Recherche",
};

function h<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls !== undefined) e.className = cls;
  return e;
}

function render(app: HTMLElement, core: Core): void {
  const state = core.state();
  app.replaceChildren();
  app.append(
    h("h1", "Où en sont les protocoles post-quantiques ?"),
    h("p", `Relevé du ${state.meta.retrieved} — ${state.measures.length} mesures. Version squelette : la page d'accueil complète arrive à l'étape 6.`, "lede"),
  );

  // Proof of the pipeline: one model figure with its provenance badge.
  const tx = state.showcases["tx-limits"]?.variants[1];
  if (tx !== undefined) {
    const total = pointer(tx.result, "/tx/total_bytes");
    const trace = pointer(tx.result, "/tx/trace") as unknown as Trace;
    if (typeof total === "number" || typeof total === "bigint") {
      const p = h("p", `${tx.label} : transaction de ${formatBytes(total)} `, "figure");
      p.append(renderBadge(badgeModel(trace)));
      app.append(p);
    }
  }

  for (const level of Object.keys(LEVEL_TEXT) as Level[]) {
    const items = state.measures.filter((m) => m.level === level);
    if (items.length === 0) continue;
    const section = h("section");
    section.append(h("h2", LEVEL_TEXT[level]));
    const ul = h("ul", undefined, "measures");
    for (const m of items) {
      const li = h("li");
      li.append(h("span", m.chain, "chain"), " ", h("strong", m.title), " ");
      li.append(renderClaim(m.status, m.sources, m.retrieved));
      ul.append(li);
    }
    section.append(ul);
    app.append(section);
  }
}

function fail(app: HTMLElement, e: unknown): void {
  const msg = e instanceof CoreError ? `${e.kind} : ${e.message}` : String(e);
  app.replaceChildren(h("p", `Le modèle n'a pas pu être chargé (${msg}).`, "status status--error"));
  console.error(e);
}

const app = document.getElementById("app");
if (app !== null) {
  loadCore()
    .then((core) => render(app, core))
    .catch((e: unknown) => fail(app, e));
}

export type { Json };
