// Contents of the home page: a disclosure button fixed at the bottom right,
// usable by touch and keyboard, that opens the list of named sections. Its
// links are plain anchors: each section gets its own address in the URL,
// which survives a reload and the Back button. The current section is marked
// while scrolling.

import { h } from "./dom";
import { tr } from "./i18n";

let previous: AbortController | undefined;

/** Builds the contents for the `section[id]` of `app` that carry a `.tag`
 * label (the opening section is "the summary"). */
export function mountToc(app: HTMLElement): void {
  unmountToc();
  const live = new AbortController();
  previous = live;
  const sections = [...app.querySelectorAll<HTMLElement>("section[id]")];
  const items = sections.map((s) => ({
    section: s,
    label: s.querySelector(".tag")?.textContent ?? tr("Le bilan", "The summary"),
  }));
  const links = items.map(({ section, label }) => h("a", { href: `#${section.id}`, class: "toc__item" }, label));
  const position = h("span", { class: "toc__position", "aria-hidden": "true" });
  const toc = h(
    "details",
    { class: "toc" },
    h("summary", null, tr("Sommaire", "Contents"), position),
    h("nav", { "aria-label": tr("Sommaire de la page", "Page contents") }, h("ol", null, ...links.map((a) => h("li", null, a)))),
  );
  document.body.append(toc);

  // Following a link closes the list; Escape closes it and gives focus back.
  toc.addEventListener("click", (ev) => {
    if ((ev.target as HTMLElement).closest("a.toc__item") !== null) toc.open = false;
  });
  toc.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !toc.open) return;
    toc.open = false;
    toc.querySelector("summary")?.focus();
  });

  const dismiss = (ev: Event) => {
    if (toc.open && ev.target instanceof Node && !toc.contains(ev.target)) toc.open = false;
  };
  document.addEventListener("pointerdown", dismiss, { signal: live.signal });
  document.addEventListener("focusin", dismiss, { signal: live.signal });

  let active = -1;
  // Current section: the last one whose top has passed a third of the screen.
  const mark = () => {
    const line = window.innerHeight / 3;
    let current = 0;
    items.forEach(({ section }, i) => {
      if (section.getBoundingClientRect().top <= line) current = i;
    });
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1) current = items.length - 1;
    if (current === active) return;
    links[active]?.removeAttribute("aria-current");
    links[current]?.setAttribute("aria-current", "true");
    position.textContent = String(current + 1).padStart(2, "0") + " / " + String(items.length).padStart(2, "0");
    active = current;
  };

  const onScroll = () => (toc.isConnected ? mark() : unmountToc());
  window.addEventListener("scroll", onScroll, { passive: true, signal: live.signal });
  window.addEventListener("resize", mark, { signal: live.signal });
  live.signal.addEventListener("abort", () => toc.remove());
  mark();
}

export function unmountToc(): void {
  previous?.abort();
  previous = undefined;
}
