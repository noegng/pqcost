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
//  3. FR-30: the explorer's values switch; FR-31: every value of the
//     validation page carries a badge, aggregation runs (RQ3) included.
//  4. No page error, no console error or warning, no host other than the local server.
//  FR-14 compares exact numbers (not substrings), the fits verdicts and the
//  worded values (limiting factor, size basis).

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

  // Replay of real transactions (palier 4): shown whenever data/replay/ has a
  // sample, every cell measured, and quoted in the Solana answer.
  const replay = evalJson(`JSON.stringify({
    samples: ${JSON.stringify(readdirSync(new URL("../../data/replay/", import.meta.url)).filter((f) => f.endsWith(".json")).length)},
    section: document.getElementById('reel') !== null,
    rows: document.querySelectorAll('#reel tbody tr').length,
    // Every figure of the section: the table cells, and the lines of the
    // list that carry a share (the method line has none).
    ...(() => {
      const figures = [...document.querySelectorAll('#reel tbody td'), ...[...document.querySelectorAll('.replay__facts li')].filter(e => /\\d ?%/.test(e.textContent))];
      return { cells: figures.length, measured: figures.filter(e => e.querySelector('.badge--measured')).length };
    })(),
    answer: document.querySelector('.answer a[href="#reel"]') !== null,
  })`);
  check(
    replay.samples === 0 ? !replay.section : replay.section && replay.rows > 0 && replay.measured === replay.cells && replay.answer,
    `rejeu : ${replay.samples} échantillon(s), ${replay.rows} variantes, ${replay.measured}/${replay.cells} cellules measured, cité dans la réponse : ${replay.answer}`,
  );

  // Timeline: every step carries its status; a link to a measure lands on one;
  // deadlines stay below the survey line; the chain filter hides the others.
  const tl = evalJson(`JSON.stringify({
    events: document.querySelectorAll('.timeline li.event').length,
    withClaim: [...document.querySelectorAll('.timeline li.event')].filter(e => e.querySelector('[class*=badge--claim]')).length,
    brokenLinks: [...document.querySelectorAll('.event__link')].filter(a => !document.getElementById(a.getAttribute('href').slice(1))).length,
    news: document.querySelectorAll('.news__card').length,
    newsWithClaim: [...document.querySelectorAll('.news__card')].filter(c => c.querySelector('[class*=badge--claim]')).length,
  })`);
  check(tl.events > 0 && tl.events === tl.withClaim, `chronologie : ${tl.withClaim}/${tl.events} étapes avec statut`);
  check(tl.brokenLinks === 0, `chronologie : ${tl.brokenLinks} lien(s) « voir la mesure » sans cible`);
  // Deadlines after the survey date and steps before it: enforced by pqcost-core.
  check(tl.news > 0 && tl.news === tl.newsWithClaim, `accueil : ${tl.newsWithClaim}/${tl.news} cartes « ce qui a bougé » avec statut`);
  // With a single chain there is no filter: then every step is Solana's.
  const filtered = evalJson(`(() => {
    const solana = document.querySelector('.filter[data-chain=solana]');
    solana?.click();
    const visible = [...document.querySelectorAll('.timeline li.event')].filter(li => !li.hidden);
    const r = { filter: solana !== null, visible: visible.length, others: visible.filter(li => li.dataset.chain !== 'solana').length };
    document.querySelector('.filter[data-chain=all]')?.click();
    return JSON.stringify(r);
  })()`);
  check(filtered.visible > 0 && filtered.others === 0, `chronologie : ${filtered.filter ? "filtre Solana" : "Solana seule, sans filtre"}, ${filtered.visible} étapes, ${filtered.others} d'une autre chaîne`);

  // Table of contents: one marker per section, each pointing to it.
  const toc = evalJson(`JSON.stringify({
    items: document.querySelectorAll('.toc a').length,
    sections: document.querySelectorAll('main section[id]').length,
    broken: [...document.querySelectorAll('.toc a')].filter(a => !document.getElementById(a.hash.slice(1))).length,
  })`);
  check(toc.items > 0 && toc.items === toc.sections && toc.broken === 0, `sommaire : ${toc.items} entrées pour ${toc.sections} sections, ${toc.broken} sans cible`);

  // ---- explorer: FR-14 on the rendered page ----
  ab("open", `${URL_}#/explorateur`);
  wait(2500);
  const files = readdirSync(scenariosDir).filter((f) => f.endsWith(".json")).sort();
  // Non-numeric expectations, as the page words them.
  const WORDS = {
    disk: "disque", network: "réseau", cpu: "CPU",
    formula: "formule", upper_bound: "borne supérieure", published_point: "point publié", interpolated: "interpolé",
  };
  let expected = 0;
  let missing = 0;
  let chartsOk = 0;
  for (const f of files) {
    const id = f.replace(".json", "");
    // Wait past the chart redraw delay (120 ms) so that charts belong to this preset.
    const page = evalJson(`(async () => {
      const s = document.querySelector('select[name=preset]');
      s.value = ${JSON.stringify(id)};
      s.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 600));
      const figures = [...document.querySelectorAll('.txfit, .metrics')].map(e => e.innerText).join('\\n');
      return JSON.stringify({
        // Group separators removed; other spaces kept so numbers stay apart.
        text: figures.replace(/[\\u202f\\u00a0]/g, ''),
        verdicts: [...document.querySelectorAll('.txfit__verdicts li')].map(l => l.textContent),
        charts: document.querySelectorAll('figure.chart').length,
        chartBadges: [...document.querySelectorAll('figure.chart')].filter(f => f.querySelector('figcaption .badge')).length,
      });
    })()`);
    const tokens = new Set(page.text.match(/-?\d+/g) ?? []);
    const scenario = JSON.parse(readFileSync(join(scenariosDir, f), "utf8"));
    for (const [ptr, want] of Object.entries(scenario.expect)) {
      expected += 1;
      let ok;
      if (typeof want === "number") ok = tokens.has(String(want)); // exact number, not a substring
      else if (typeof want === "boolean" && /\/tx\/(legacy|v1)\/fits$/.test(ptr)) {
        const v = page.verdicts[ptr.includes("legacy") ? 0 : 1] ?? "";
        ok = want ? v.startsWith("tient") : v.startsWith("ne tient pas");
      } else if (typeof want === "string") ok = page.text.includes(WORDS[want] ?? want);
      else ok = null;
      if (ok === null) {
        expected -= 1; // no visible wording defined for this expectation
        console.log(`     non contrôlé : ${id} ${ptr} = ${JSON.stringify(want)}`);
      } else if (!ok) {
        missing += 1;
        console.log(`     absent : ${id} ${ptr} = ${JSON.stringify(want)}`);
      }
    }
    if (page.charts === 5 && page.chartBadges === 5) chartsOk += 1;
    else console.log(`     ${id} : ${page.chartBadges}/${page.charts} graphiques avec badge`);
  }
  check(files.length === 5 && missing === 0, `FR-14 page rendue : ${expected - missing}/${expected} attendus trouvés à l'identique (${files.length} scénarios)`);
  check(chartsOk === files.length, `explorateur : 5 graphiques badgés pour ${chartsOk}/${files.length} préréglages`);

  // ---- FR-30: values switch of the explorer ----
  ab("open", `${URL_}?valeurs=mesurees#/explorateur`);
  wait(1500);
  const meas = evalJson(`JSON.stringify({
    checked: document.querySelector('input[name=values]:checked')?.value,
    measuredBadges: document.querySelectorAll('.results .badge--measured').length,
  })`);
  check(meas.checked === "measured" && meas.measuredBadges > 0, `bascule : mode mesuré depuis l'adresse, ${meas.measuredBadges} badge(s) measured`);
  evalJs(`(() => { const r = document.querySelector('input[name=values][value=paper]'); r.checked = true; r.dispatchEvent(new Event('input', { bubbles: true })); return "ok"; })()`);
  wait(800);
  const paperMode = evalJson(`JSON.stringify({ search: location.search, measuredBadges: document.querySelectorAll('.results .badge--measured').length })`);
  check(paperMode.search === "" && paperMode.measuredBadges === 0, `bascule : retour aux publications (adresse « ${paperMode.search} », ${paperMode.measuredBadges} badge measured)`);

  // ---- FR-31: validation page ----
  ab("open", `${URL_}#/validation`);
  wait(1200);
  const val = evalJson(`JSON.stringify({
    tables: document.querySelectorAll('table.validation').length,
    rows: document.querySelectorAll('table.validation tbody tr').length,
    valueCells: [...document.querySelectorAll('table.validation tbody tr')].flatMap(tr => [...tr.querySelectorAll('td')].slice(0, -1)).length,
    valueCellsOk: [...document.querySelectorAll('table.validation tbody tr')].flatMap(tr => [...tr.querySelectorAll('td')].slice(0, -1)).filter(td => td.querySelector('.badge') || /aucune valeur publiée|pas de valeur dans le modèle|signature|clé publique/.test(td.textContent)).length,
    current: document.querySelector('.nav-validation')?.getAttribute('aria-current'),
    aggTables: document.querySelectorAll('#agg-title ~ div table.validation').length,
    aggRows: document.querySelectorAll('#agg-title ~ div table.validation tbody tr').length,
    aggCells: [...document.querySelectorAll('#agg-title ~ div table.validation tbody td')].length,
    aggCellsOk: [...document.querySelectorAll('#agg-title ~ div table.validation tbody td')].filter(td => td.querySelector('.badge') || /pas de valeur dans le modèle/.test(td.textContent)).length,
  })`);
  check(val.tables === 3 + val.aggTables && val.rows > 0, `validation : ${val.tables} tableaux, ${val.rows} lignes`);
  check(val.valueCells === val.valueCellsOk, `validation : ${val.valueCellsOk}/${val.valueCells} valeurs avec badge (ou sans valeur publiée)`);
  check(val.current === "page", "validation : lien de l'en-tête marqué comme page courante");
  // RQ3 (palier 5): one table per measured aggregation construction.
  check(val.aggTables === 3 && val.aggRows > 0, `agrégation : ${val.aggTables} tableaux, ${val.aggRows} lignes`);
  check(val.aggCells === val.aggCellsOk, `agrégation : ${val.aggCellsOk}/${val.aggCells} valeurs avec badge (ou sans valeur dans le modèle)`);
  ab("open", `${URL_}#/explorateur`);
  wait(1500);

  // ---- English version: same badges, English texts, choice kept on reload ----
  evalJs(`document.querySelector('.lang button[data-lang=en]').click(); "ok"`);
  wait(800);
  const enExplorer = evalJson(`JSON.stringify({
    lang: document.documentElement.lang,
    charts: document.querySelectorAll('figure.chart').length,
    chartBadges: [...document.querySelectorAll('figure.chart')].filter(f => f.querySelector('figcaption .badge')).length,
    title: document.querySelector('main h1')?.textContent,
  })`);
  check(enExplorer.lang === "en" && enExplorer.title === "Model explorer", `anglais : explorateur traduit (${enExplorer.title}, lang=${enExplorer.lang})`);
  check(evalJs(`document.querySelectorAll('.toc').length`) === 0, "sommaire absent de l'explorateur");
  check(enExplorer.charts === 5 && enExplorer.chartBadges === 5, `anglais : ${enExplorer.chartBadges}/${enExplorer.charts} graphiques avec badge`);
  ab("open", URL_);
  wait(1500);
  const enHome = evalJson(`JSON.stringify({
    lang: document.documentElement.lang,
    pressed: document.querySelector('.lang button[aria-pressed=true]')?.dataset.lang,
    cells: document.querySelectorAll('.figures td').length,
    cellsWithBadge: [...document.querySelectorAll('.figures td')].filter(td => td.querySelector('.badge')).length,
    events: document.querySelectorAll('.timeline li.event').length,
    eventsWithClaim: [...document.querySelectorAll('.timeline li.event')].filter(e => e.querySelector('[class*=badge--claim]')).length,
    french: ['Relevé du', 'Voir la chronologie', 'échéance annoncée', 'Entrées d','Mesures concernées', 'à vérifier'].filter(w => document.querySelector('main').innerText.includes(w)),
  })`);
  check(enHome.lang === "en" && enHome.pressed === "en", `anglais : choix conservé au rechargement (lang=${enHome.lang})`);
  check(enHome.cells > 0 && enHome.cells === enHome.cellsWithBadge, `anglais : ${enHome.cellsWithBadge}/${enHome.cells} cellules chiffrées avec badge`);
  check(enHome.events > 0 && enHome.events === enHome.eventsWithClaim, `anglais : ${enHome.eventsWithClaim}/${enHome.events} étapes avec statut`);
  check(enHome.french.length === 0, `anglais : aucun texte français repéré${enHome.french.length ? ` (${enHome.french.join(", ")})` : ""}`);
  evalJs(`document.querySelector('.lang button[data-lang=fr]').click(); "ok"`);
  wait(500);
  const back = evalJs(`document.documentElement.lang + "|" + document.querySelector('#hero-title').textContent`);
  check(back.startsWith("fr|Les blockchains"), `retour au français : ${back.slice(0, 40)}`);

  // ---- errors and hosts ----
  const errors = ab("errors");
  check(errors === "", `aucune erreur de page${errors ? ` (${errors})` : ""}`);
  const consoleOut = ab("console");
  const consoleErrors = consoleOut.split("\n").filter((l) => /error|warn/i.test(l));
  check(consoleErrors.length === 0, `aucune erreur ni alerte console${consoleErrors.length ? ` (${consoleErrors.join(" | ")})` : ""}`);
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
