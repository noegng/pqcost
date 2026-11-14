#!/usr/bin/env node
// Rendered-page checks, replayable (palier 1, verifier reserve 5).
// Requires `agent-browser` on PATH and a built site (`npm run build`).
// Not run in CI (no browser there); run it locally before a merge:
//   node scripts/check-rendered.mjs
//
// Checks:
//  1. FR-14 on the rendered explorer: for each of the 5 reference scenarios
//     (presets), every integer expected by the core's test appears on the page.
//  2. Every figure cell of the home page and every chart carries a badge.
//  3. No page error, no console error, no host other than the local server.

import { execFileSync, spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const scenariosDir = join(web, "../crates/pqcost-core/tests/scenarios");
const PORT = 4318;
const URL_ = `http://localhost:${PORT}/`;

const ab = (...args) => execFileSync("agent-browser", args, { encoding: "utf8" }).trim();
// `agent-browser eval` prints the JSON of the returned value; our snippets
// return JSON strings, hence the two decodings.
const evalJs = (js) => JSON.parse(ab("eval", js));
const evalJson = (js) => JSON.parse(evalJs(js));
const wait = (ms) => ab("wait", String(ms));

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};

const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: web, stdio: "ignore" });
try {
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(URL_);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  // ---- home page ----
  ab("open", URL_);
  wait(1500);
  const home = evalJson(`JSON.stringify({
    cells: document.querySelectorAll('.figures td').length,
    cellsWithBadge: [...document.querySelectorAll('.figures td')].filter(td => td.querySelector('.badge')).length,
    measures: document.querySelectorAll('article.measure, .elsewhere tbody tr').length,
    measuresWithClaim: [...document.querySelectorAll('article.measure, .elsewhere tbody tr')].filter(m => m.querySelector('[class*=badge--claim]')).length,
  })`);
  check(home.cells > 0 && home.cells === home.cellsWithBadge, `accueil : ${home.cellsWithBadge}/${home.cells} cellules chiffrées avec badge`);
  check(home.measures > 0 && home.measures === home.measuresWithClaim, `accueil : ${home.measuresWithClaim}/${home.measures} mesures avec statut`);

  // ---- explorer: FR-14 on the rendered page ----
  ab("open", `${URL_}#/explorateur`);
  wait(2500);
  const files = readdirSync(scenariosDir).filter((f) => f.endsWith(".json")).sort();
  let expected = 0;
  let missing = 0;
  for (const f of files) {
    const id = f.replace(".json", "");
    const text = evalJs(`(async () => {
      const s = document.querySelector('select[name=preset]');
      s.value = ${JSON.stringify(id)};
      s.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 50));
      return JSON.stringify(document.querySelector('.results').innerText.replace(/[\\s\\u202f\\u00a0]/g, ''));
    })()`);
    const scenario = JSON.parse(readFileSync(join(scenariosDir, f), "utf8"));
    for (const [ptr, want] of Object.entries(scenario.expect)) {
      if (typeof want !== "number") continue;
      expected += 1;
      if (!text.includes(String(want))) {
        missing += 1;
        console.log(`     absent : ${id} ${ptr} = ${want}`);
      }
    }
  }
  check(files.length === 5 && missing === 0, `FR-14 page rendue : ${expected - missing}/${expected} valeurs attendues trouvées (${files.length} scénarios)`);

  wait(800); // charts are drawn after a short debounce
  const charts = evalJson(`JSON.stringify({
    charts: document.querySelectorAll('figure.chart').length,
    withBadge: [...document.querySelectorAll('figure.chart')].filter(f => f.querySelector('figcaption .badge')).length,
    groups: document.querySelectorAll('.metric').length,
  })`);
  check(charts.charts === 5 && charts.withBadge === 5, `explorateur : ${charts.withBadge}/${charts.charts} graphiques avec badge`);

  // ---- errors and hosts ----
  const errors = ab("errors");
  check(errors === "", `aucune erreur de page${errors ? ` (${errors})` : ""}`);
  const hosts = evalJson(`JSON.stringify([...new Set(performance.getEntriesByType('resource').map(e => new URL(e.name).host))])`);
  check(hosts.every((h) => h === `localhost:${PORT}`), `hôtes contactés : ${hosts.join(", ")}`);
} finally {
  try {
    ab("close");
  } catch {}
  server.kill();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} contrôle(s) en échec`);
  process.exit(1);
}
console.log("\ntous les contrôles du rendu passent");
