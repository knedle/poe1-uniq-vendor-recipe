# CLAUDE.md

## Co to je
Web pro ekonomiku vendor receptů na unique předměty (PoE1). Zisk = cena výsledku − součet cen
vstupů, spolehlivost podle počtu nabídek na poe.ninja. Vzor: `E:\docker\heist`.
Spec a plán: `docs/superpowers/`.

## Spuštění
`node server.js` (port `$PORT` nebo 3000), `npm test`, `docker compose up -d` (jen lokálně).
Žádné npm závislosti — jen Node vestavěné moduly.

## Architektura
- `recipes.json` — recepty + pooly. Typy položek: `unique`, `currency`, `gem`, `cheapest` (pool), `manual` (ruční cena).
- `lib/calc.js` — výpočet ceny/zisku/spolehlivosti; UMD, běží v Node i v prohlížeči (`window.Calc`).
- `lib/ninja.js` — stažení z poe.ninja (`fetchRawLeague`) a výběr cen (`extractPrices`). Endpointy: `docs/source/ninja-endpoints.md`.
  Currency jde přes **exchange** endpoint (starý currency overview vrací jen pár položek).
- `lib/service.js` — cache `cache/<liga>.json`, TTL 1 h, de-duplikace souběžných stažení, stale-on-error.
- `server.js` — `/api/leagues`, `/api/cache-status`, `/api/prices`; statika jen z allowlistu `PUBLIC_FILES`.
- `index.html` — SPA; ruční ceny v `localStorage` (`poe1-uniq:overrides`).

## Pravidla
- Unique: nejlevnější varianta bez linků, ne Foulborn. Gem: přesná varianta, jinak nejlevnější s vyšším levelem/kvalitou (`approx`).
- Spolehlivost: ≥ 20 nabídek zelená, 5–19 oranžová, jinak červená (i když nabídek < potřebné množství).
- Nenaceněný vstup se nikdy nepočítá jako 0 → recept „neúplný“.
- User-Agent ven: `poe1-uniq/1.0 (https://poe1-uniq-vendor-recipe.onrender.com/)` — žádné osobní údaje.

## Aktualizace receptů
Uprav `recipes.json`; `test/recipes.test.js` ověří, že názvy existují ve fixtures
(`test/fixtures`, obnov přes `scripts/probe-ninja.js <liga> <dir>` + `scripts/trim-fixtures.js`).

## Nasazení
Live: https://poe1-uniq-vendor-recipe.onrender.com/ — Render, auto-deploy z `main` repa `github.com/knedle/poe1-uniq-vendor-recipe`.
Render (dočasný disk — cache nepřežije redeploy/uspání; první návštěva po probuzení stahuje znovu).
