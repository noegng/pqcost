// Entry point: loads the model once, then routes between the two pages.
//   #/ (default) → "Où en sont les protocoles"   #/explorateur → explorer
// In-page anchors (#solana, #fig-…) stay on the home page.

import "@fontsource-variable/newsreader";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { CoreError, loadCore, type Core } from "./core";
import { h } from "./dom";
import { lang, setLang, tr, type Lang } from "./i18n";
import { renderHome } from "./pages/home";
import { mountToc, unmountToc } from "./toc";

type Route = "home" | "explorer";

const route = (): Route => (location.hash.startsWith("#/explorateur") ? "explorer" : "home");

function markNav(r: Route): void {
  for (const a of document.querySelectorAll<HTMLAnchorElement>(".site-header nav a")) {
    if (a.dataset["route"] === r) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

const siteName = () => tr("Vers des blockchains post-quantiques", "The road to post-quantum blockchains");

/** Texts of the static shell (index.html), in the current language. */
function shell(): void {
  const l = lang();
  document.documentElement.lang = l;
  const name = document.querySelector(".site-header__name");
  if (name !== null) name.textContent = siteName();
  const nav: Record<string, string> = {
    "#/": tr("État des lieux", "State of play"),
    "#chronologie": tr("Chronologie", "Timeline"),
    "#chiffres": tr("Chiffres", "Figures"),
    "#/explorateur": tr("Modèle", "Model"),
  };
  for (const a of document.querySelectorAll<HTMLAnchorElement>(".site-header nav a")) {
    const text = nav[a.getAttribute("href") ?? ""];
    if (text !== undefined) a.textContent = text;
  }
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
  } else {
    renderHome(app, core.state());
    mountToc(app);
  }
  markNav(r);
  document.title =
    r === "explorer"
      ? `${siteName()} — ${tr("explorateur du modèle", "model explorer")}`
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
