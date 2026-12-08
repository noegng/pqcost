// Tiny DOM helpers (no framework, plan D2).

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> | null = null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (attrs !== null) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v;
      else e.setAttribute(k, v);
    }
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c);
  }
  return e;
}

export function externalLink(url: string, text: string): HTMLAnchorElement {
  return h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text);
}

/** Says a short message to screen readers through the page's live region
 * (route change, recalculation). */
export function announce(message: string): void {
  const live = document.getElementById("announce");
  if (live === null) return;
  // Emptied first, so that the same message twice is read twice.
  live.textContent = "";
  window.setTimeout(() => (live.textContent = message), 50);
}
