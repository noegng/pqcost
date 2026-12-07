// Entry point: loads the model once, then routes between the two pages.
//   #/ (default) → "Où en sont les protocoles"   #/explorateur → explorer
// In-page anchors (#solana, #fig-…) stay on the home page.

import "@fontsource-variable/newsreader";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { CoreError, loadCore, type Core } from "./core";
import { h } from "./dom";
import { renderHome } from "./pages/home";

type Route = "home" | "explorer";

const route = (): Route => (location.hash.startsWith("#/explorateur") ? "explorer" : "home");

function markNav(r: Route): void {
  for (const a of document.querySelectorAll<HTMLAnchorElement>(".site-header nav a")) {
    if (a.dataset["route"] === r) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

async function show(app: HTMLElement, core: Core, previous: Route | null): Promise<Route> {
  const r = route();
  if (r === previous) return r;
  // The explorer (and its chart library) is loaded only when visited.
  if (r === "explorer") (await import("./pages/explorer")).renderExplorer(app, core);
  else renderHome(app, core.state());
  markNav(r);
  document.title = r === "explorer" ? "pqcost — explorateur du modèle" : "pqcost — où en sont les protocoles post-quantiques ?";
  if (previous !== null) window.scrollTo(0, 0);
  // Anchor targets exist only after rendering.
  const id = location.hash.slice(1);
  if (r === "home" && id !== "" && !id.startsWith("/")) document.getElementById(id)?.scrollIntoView();
  return r;
}

function fail(app: HTMLElement, e: unknown): void {
  const msg = e instanceof CoreError ? `${e.kind} : ${e.message}` : String(e);
  app.replaceChildren(h("p", { class: "status status--error", role: "alert" }, `Le modèle n'a pas pu être chargé (${msg}).`));
  console.error(e);
}

const app = document.getElementById("app");
if (app !== null) {
  loadCore()
    .then(async (core) => {
      let current = await show(app, core, null);
      window.addEventListener("hashchange", () => {
        show(app, core, current)
          .then((r) => (current = r))
          .catch((e: unknown) => fail(app, e));
      });
    })
    .catch((e: unknown) => fail(app, e));
}
