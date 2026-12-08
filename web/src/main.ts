// Entry point: loads the model once, then routes between the two pages.
//   #/ (default) → "Où en sont les protocoles"   #/explorateur → explorer
//   #/validation → model against measurements (FR-31)
// In-page anchors (#solana, #fig-…) stay on the home page.

import "@fontsource-variable/newsreader";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { CoreError, loadCore, type Core } from "./core";
import { h } from "./dom";
import { lang, setLang, tr, type Lang } from "./i18n";
import { renderHome } from "./pages/home";
import { runAggregationValidation, runValidation } from "./measured-model";
import { runReplay } from "./replay-model";
import { mountToc, unmountToc } from "./toc";

type Route = "home" | "explorer" | "validation";

const route = (): Route =>
  location.hash.startsWith("#/explorateur") ? "explorer" : location.hash.startsWith("#/validation") ? "validation" : "home";

/** The header's first link leads from the home page to the explorer and back
 * (the home page's sections are in the table of contents on the right); the
 * second leads to the validation page. */
function markNav(r: Route): void {
  const v = document.querySelector<HTMLAnchorElement>(".nav-validation");
  if (v !== null) {
    v.textContent = tr("Validation", "Validation");
    if (r === "validation") v.setAttribute("aria-current", "page");
    else v.removeAttribute("aria-current");
  }
  const a = document.querySelector<HTMLAnchorElement>(".nav-switch");
  if (a === null) return;
  const arrow = (t: string) => h("span", { "aria-hidden": "true" }, t);
  if (r === "home") {
    a.href = "#/explorateur";
    a.replaceChildren(tr("Explorer le modèle", "Explore the model"), " ", arrow("→"));
  } else {
    a.href = "#/";
    a.replaceChildren(arrow("←"), " ", tr("État des lieux", "State of play"));
  }
}

const siteName = () => tr("Vers des blockchains post-quantiques", "The road to post-quantum blockchains");

/** Texts of the static shell (index.html), in the current language. */
function shell(): void {
  const l = lang();
  document.documentElement.lang = l;
  const name = document.querySelector(".site-header__name");
  if (name !== null) name.textContent = siteName();
  markNav(route());
  document.querySelector(".site-header nav")?.setAttribute("aria-label", tr("Pages", "Pages"));
  for (const b of document.querySelectorAll<HTMLButtonElement>(".lang button")) b.setAttribute("aria-pressed", String(b.dataset["lang"] === l));
  const footer = document.getElementById("footer-text");
  if (footer !== null)
    footer.replaceChildren(
      tr("Modèle de coûts pqcost et état des lieux de la signature post-quantique. Sources dans ", "pqcost cost model and state of play of post-quantum signatures. Sources in "),
      h("code", null, "docs/sources.md"),
      tr(", décisions dans ", ", decisions in "),
      h("code", null, "docs/journal.md"),
      tr(" (en français).", " (in French)."),
    );
  document.querySelector('meta[name="description"]')?.setAttribute(
    "content",
    tr(
      "État des lieux de la signature post-quantique sur les blockchains à haut débit : mesures, chronologie et chiffres du modèle pqcost.",
      "State of play of post-quantum signatures on high-throughput blockchains: measures, timeline and figures from the pqcost model.",
    ),
  );
}

async function show(app: HTMLElement, core: Core, previous: Route | null): Promise<Route> {
  const r = route();
  if (r === previous) return r;
  // The explorer (and its chart library) is loaded only when visited.
  if (r === "explorer") {
    unmountToc();
    (await import("./pages/explorer")).renderExplorer(app, core);
  } else if (r === "validation") {
    unmountToc();
    const labels = Object.fromEntries(
      Object.values((core.catalog() as unknown as { schemes: Record<string, { id: string; label: string }> }).schemes).map((s) => [s.id, s.label]),
    );
    (await import("./pages/validation")).renderValidation(app, runValidation(core), labels, runAggregationValidation(core));
  } else {
    renderHome(app, core.state(), runReplay(core));
    mountToc(app);
  }
  markNav(r);
  document.title =
    r === "explorer"
      ? `${siteName()} — ${tr("explorateur du modèle", "model explorer")}`
      : r === "validation"
        ? `${siteName()} — ${tr("validation du modèle", "model validation")}`
        : siteName();
  if (previous !== null) window.scrollTo(0, 0);
  // Anchor targets exist only after rendering.
  const id = location.hash.slice(1);
  if (r === "home" && id !== "" && !id.startsWith("/")) document.getElementById(id)?.scrollIntoView();
  return r;
}

function fail(app: HTMLElement, e: unknown): void {
  const msg = e instanceof CoreError ? `${e.kind} : ${e.message}` : String(e);
  app.replaceChildren(h("p", { class: "status status--error", role: "alert" }, `${tr("Le modèle n'a pas pu être chargé", "The model could not be loaded")} (${msg}).`));
  console.error(e);
}

shell();
const app = document.getElementById("app");
if (app !== null) {
  loadCore()
    .then(async (core) => {
      let current = await show(app, core, null);
      // Switching language draws the current page again, at the same scroll.
      document.querySelector(".lang")?.addEventListener("click", (ev) => {
        const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-lang]");
        const l = b?.dataset["lang"];
        if ((l !== "fr" && l !== "en") || l === lang()) return;
        setLang(l as Lang);
        shell();
        const y = window.scrollY;
        show(app, core, null)
          .then((r) => {
            current = r;
            window.scrollTo(0, y);
          })
          .catch((e: unknown) => fail(app, e));
      });
      window.addEventListener("hashchange", () => {
        show(app, core, current)
          .then((r) => (current = r))
          .catch((e: unknown) => fail(app, e));
      });
    })
    .catch((e: unknown) => fail(app, e));
}
