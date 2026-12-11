// Entry point: loads the model once, then routes between the two pages.
//   #/ (default) → "Où en sont les protocoles"   #/explorateur → explorer
//   #/validation → model against measurements (FR-31)
// In-page anchors (#solana, #fig-…) stay on the home page.

import "@fontsource-variable/newsreader";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { CoreError, loadCore, type Core } from "./core";
import { announce, h } from "./dom";
import { lang, setLang, tr, type Lang } from "./i18n";
import { renderHome } from "./pages/home";
import { runAggregationValidation, runValidation } from "./measured-model";
import { runReplay } from "./replay-model";
import { mountToc, unmountToc } from "./toc";

type Route = "home" | "explorer" | "validation";

const route = (): Route =>
  location.hash.startsWith("#/explorateur") ? "explorer" : location.hash.startsWith("#/validation") ? "validation" : "home";

const REPO = "https://github.com/noegng/quantum-atlas/blob/main/";

/** The header's three pages, the same from every route; the current one
 * carries `aria-current`. */
function markNav(r: Route): void {
  const text: Record<Route, string> = {
    home: tr("État des lieux", "State of play"),
    explorer: tr("Simuler un scénario", "Simulate a scenario"),
    validation: tr("Vérifier les mesures", "Check the measures"),
  };
  for (const a of document.querySelectorAll<HTMLAnchorElement>(".nav-link")) {
    const target = a.dataset["route"] as Route | undefined;
    if (target === undefined) continue;
    a.textContent = text[target];
    if (target === r) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

const siteName = () => tr("Vers des blockchains post-quantiques", "The road to post-quantum blockchains");

/** Texts of the static shell (index.html), in the current language. */
function shell(): void {
  const l = lang();
  document.documentElement.lang = l;
  document.querySelector(".lang")?.setAttribute("aria-label", tr("Langue", "Language"));
  const loading = document.querySelector("#app > .status");
  if (loading) loading.textContent = tr("Chargement du modèle…", "Loading the model…");
  const name = document.querySelector(".site-header__name");
  if (name !== null) name.textContent = siteName();
  markNav(route());
  document.querySelector(".site-header nav")?.setAttribute("aria-label", tr("Pages", "Pages"));
  for (const b of document.querySelectorAll<HTMLButtonElement>(".lang button")) b.setAttribute("aria-pressed", String(b.dataset["lang"] === l));
  const skip = document.querySelector(".skip");
  if (skip !== null) skip.textContent = tr("Aller au contenu", "Skip to content");
  const footer = document.getElementById("footer-text");
  if (footer !== null)
    footer.replaceChildren(
      tr("Modèle de coûts et état des lieux de la signature post-quantique. ", "Cost model and state of play of post-quantum signatures. "),
      h("a", { href: `${REPO}docs/sources.md` }, tr("Sources", "Sources")),
      ", ",
      h("a", { href: `${REPO}docs/journal.md` }, tr("journal des décisions", "decision journal")),
      ", ",
      h("a", { href: `${REPO}docs/etat-des-lieux.md` }, tr("état des lieux rédigé", "written survey")),
      tr(".", " (in French)."),
    );
  document.querySelector('meta[name="description"]')?.setAttribute(
    "content",
    tr(
      "État des lieux de la signature post-quantique sur les blockchains à haut débit : mesures, chronologie et chiffres du modèle.",
      "State of play of post-quantum signatures on high-throughput blockchains: measures, timeline and figures from the model.",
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
  // Anchor targets exist only after rendering. A section address scrolls to
  // its section; otherwise a new page starts at its top, focus on its title,
  // so that a keyboard or screen reader user starts from there.
  const id = location.hash.slice(1);
  const target = r === "home" && id !== "" && !id.startsWith("/") ? document.getElementById(id) : null;
  if (target !== null) target.scrollIntoView();
  else if (previous !== null) {
    window.scrollTo(0, 0);
    const title = app.querySelector<HTMLElement>("h1");
    if (title !== null) {
      title.setAttribute("tabindex", "-1");
      title.focus({ preventScroll: true });
    }
    announce(document.title);
  }
  return r;
}

/** Without the model, the page still leads to the written survey. */
function fail(app: HTMLElement, e: unknown): void {
  const msg = e instanceof CoreError ? `${e.kind} : ${e.message}` : String(e);
  app.replaceChildren(
    h("p", { class: "status status--error", role: "alert" }, `${tr("Le modèle n'a pas pu être chargé", "The model could not be loaded")} (${msg}).`),
    h(
      "p",
      { class: "status" },
      tr("L'état des lieux reste lisible sans lui : ", "The state of play can still be read without it (in French): "),
      h("a", { href: `${REPO}docs/etat-des-lieux.md` }, tr("état des lieux rédigé, avec ses sources", "written survey, with its sources")),
      tr(", et les ", ", and the "),
      h("a", { href: `${REPO}params/protocol_state.toml` }, tr("données structurées", "structured data")),
      ".",
    ),
  );
  console.error(e);
}

shell();
const app = document.getElementById("app");
// The skip link must not change the route: it moves focus to the content.
document.querySelector(".skip")?.addEventListener("click", (ev) => {
  ev.preventDefault();
  const target = app?.querySelector<HTMLElement>("h1") ?? app;
  target?.setAttribute("tabindex", "-1");
  target?.focus();
});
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
        const url = new URL(location.href);
        if (url.searchParams.has("lang")) {
          url.searchParams.set("lang", l);
          history.replaceState(history.state, "", url);
        }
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
