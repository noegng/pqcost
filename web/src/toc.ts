// Table of contents on the right edge of the home page: a rail of markers,
// one per section, that opens into the section titles while the page scrolls
// (or on hover and keyboard focus) and folds back once it stops.

import { h } from "./dom";
import { tr } from "./i18n";

const IDLE_MS = 1200;

let previous: AbortController | undefined;

/** Builds the rail for the `section[id]` of `app` that carry a `.tag` label. */
export function mountToc(app: HTMLElement): void {
  unmountToc();
  const live = new AbortController();
  previous = live;
  const sections = [...app.querySelectorAll<HTMLElement>("section[id]")];
  const items = sections.map((s) => ({
    section: s,
    label: s.querySelector(".tag")?.textContent ?? "Introduction",
  }));
  const links = items.map(({ section, label }) =>
    h("a", { href: `#${section.id}`, class: "toc__item" }, h("span", { class: "toc__mark", "aria-hidden": "true" }), h("span", { class: "toc__label" }, label)),
  );
  const toc = h("nav", { class: "toc", "aria-label": tr("Sommaire", "Contents") }, h("ol", null, ...links.map((a) => h("li", null, a))));
  document.body.append(toc);

  // Anchor links keep the hash for the router: scroll by hand instead.
  toc.addEventListener("click", (ev) => {
    const a = (ev.target as HTMLElement).closest<HTMLAnchorElement>("a.toc__item");
    if (a === null) return;
    ev.preventDefault();
    document.getElementById(a.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  });

  // Current section: the last one whose top has passed a third of the screen.
  const mark = () => {
    const line = window.innerHeight / 3;
    let current = 0;
    items.forEach(({ section }, i) => {
      if (section.getBoundingClientRect().top <= line) current = i;
    });
    links.forEach((a, i) => (i === current ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  };

  let idle: number | undefined;
  const onScroll = () => {
    if (!toc.isConnected) return unmountToc();
    mark();
    toc.classList.add("toc--open");
    window.clearTimeout(idle);
    idle = window.setTimeout(() => toc.classList.remove("toc--open"), IDLE_MS);
  };
  window.addEventListener("scroll", onScroll, { passive: true, signal: live.signal });
  window.addEventListener("resize", mark, { signal: live.signal });
  live.signal.addEventListener("abort", () => {
    window.clearTimeout(idle);
    toc.remove();
  });
  mark();
}

export function unmountToc(): void {
  previous?.abort();
  previous = undefined;
}
