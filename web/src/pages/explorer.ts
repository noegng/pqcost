// Explorer of the model (FR-10 to FR-13): filled at step 7.

import type { Core } from "../core";
import { h } from "../dom";

export function renderExplorer(app: HTMLElement, _core: Core): void {
  app.replaceChildren(h("h1", null, "Explorateur du modèle"), h("p", { class: "lede" }, "En construction."));
}
