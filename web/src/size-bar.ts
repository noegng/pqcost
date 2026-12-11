import { h } from "./dom";

/** All rows in a comparison use the same scale. Only the excess is red. */
export function sizeBar() {
  const fill = h("span", { class: "overflow-chart__fill" });
  const excess = h("span", { class: "cost-excess" });
  const track = h("div", { class: "overflow-chart__track", "aria-hidden": "true" }, fill, excess);
  function update(size: number | null, scale: number, limit?: number) {
    track.hidden = size === null;
    track.classList.toggle("cost-margin", limit !== undefined);
    const within = Math.min(size ?? 0, limit ?? Infinity);
    const over = (size ?? 0) - within;
    track.style.setProperty("--threshold", `${scale && limit !== undefined ? limit / scale * 100 : 0}%`);
    fill.style.transform = `scaleX(${scale ? within / scale : 0})`;
    excess.style.transform = `scaleX(${scale ? over / scale : 0})`;
  }
  return { track, update };
}
