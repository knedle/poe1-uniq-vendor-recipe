# poe1-uniq Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web, který na klik nacení vstupy a výsledky vendor receptů na unique předměty z poe.ninja a ukáže zisk a spolehlivost.

**Architecture:** Kopie vzoru `E:\docker\heist`: Node HTTP server bez závislostí proxuje poe.ninja s hodinovou file cache a vrací jen ceny položek, které recepty potřebují. Výpočet zisku/spolehlivosti je v `lib/calc.js`, který běží v Node testech i v prohlížeči (ruční přepisy cen se počítají na klientu). `index.html` je SPA s inline CSS/JS.

**Tech Stack:** Node.js 22, jen vestavěné moduly, testy `node --test`; vanilla HTML/CSS/JS; Render.

**Spec:** `docs/superpowers/specs/2026-12-16-uniq-recipes-design.md` (čti spolu s tímto plánem). Zdroj receptů: `docs/source/poeqol-recipe-extra-2026-12-16.json`.

## Global Constraints

- Žádné npm závislosti; `node server.js`, port `process.env.PORT || 3000`.
- Cache TTL 1 h (`60 * 60 * 1000`), stejná konstanta na serveru i klientu.
- User-Agent všech požadavků ven: `poe1-uniq/1.0` (po nasazení `poe1-uniq/1.0 (<render URL>)`); nikdy osobní údaje.
- Spolehlivost: zelená ≥ 20 nabídek, oranžová 5–19, červená < 5 nebo bez ceny nebo `listingCount < qty`.
- Nenaceněný vstup se nikdy nepočítá jako 0: recept je pak „neúplný“ a zisk `null`.
- Unique: bere se nejlevnější varianta bez linků (`links` chybí/0), ne Foulborn, ne relic; víc variant → příznak `variants > 1`.
- Ceny = `chaosValue` (resp. `chaosEquivalent` u currency) bez srážek.
- Výchozí liga = první challenge liga z `/api/leagues` (logika z `heist/index.html:799-815`).
- UI texty česky. Zakládání GitHub repa a Render služby jen po výslovném souhlasu uživatele.

## Review Focus

1. Liga, kde poe.ninja vrací prázdné `lines` (start ligy) → žádný pád, všechny recepty „neúplné“, žádný falešný zisk. Test v Task 4 (`extractPrices` s prázdnými daty) a Task 3.
2. Unique vstup, který má na poe.ninja jen linkované/Foulborn varianty → nenaceněný (ne cena 6-linku). Test v Task 4.
3. Neplatný ruční přepis (prázdný, záporný, text, NaN z `localStorage`) → použije se výchozí hodnota z `recipes.json`. Test v Task 3.
4. Liga s mezerami / znaky (`Hardcore Mirage`, `../x`) → bezpečný název cache souboru, URL-enkódování. Test v Task 5.
5. poe.ninja nedostupné při studeném startu bez cache → HTTP 502 s chybou v JSON, server běží dál; se starou cache → vrátí ji s `stale: true`. Test v Task 5 a 6.

---

## File Structure

| Soubor | Odpovědnost |
|---|---|
| `recipes.json` | Data receptů + definice poolů pro `cheapest` |
| `lib/calc.js` | Čisté funkce: klíče položek, nacenění vstupu, spolehlivost, vyhodnocení receptu. UMD: `module.exports` v Node, `window.Calc` v prohlížeči |
| `lib/ninja.js` | Seznam poe.ninja kategorií/URL, `fetchRawLeague`, čisté `extractPrices` |
| `lib/service.js` | Cache na disku, TTL, de-duplikace souběžných stažení, stale-on-error |
| `server.js` | HTTP routy + statické soubory (převzato z heist) |
| `index.html` | SPA |
| `test/*.test.js`, `test/fixtures/*.json` | Testy a ořezané vzorky poe.ninja |
| `Dockerfile`, `docker-compose.yml`, `package.json`, `.gitignore`, `README.md`, `CLAUDE.md` | Provoz a dokumentace |

---

### Task 1: Scaffold + průzkum poe.ninja + fixtures

**Files:**
- Create: `package.json`, `.gitignore`, `Dockerfile`, `docker-compose.yml`, `docs/source/ninja-endpoints.md`, `test/fixtures/{currency,SkillGem,UniqueAccessory,UniqueWeapon,UniqueJewel,UniqueMap}.json`, `scripts/probe-ninja.js`

**Interfaces:**
- Produces: fixtures ve tvaru `{ "lines": [...] }` (ořezané na položky z receptů + ~10 dalších prstenů); `docs/source/ninja-endpoints.md` s ověřenými URL a názvy polí.

- [ ] **Step 1:** `git init`, `package.json` (`name: "poe1-uniq"`, scripts `start: node server.js`, `test: node --test test/`), `.gitignore` (`node_modules/`, `.env`, `cache/`), `Dockerfile` a `docker-compose.yml` podle heist (COPY `server.js index.html recipes.json lib/ ./` resp. adresáře; container `poe1-uniq`).
- [ ] **Step 2:** Napiš `scripts/probe-ninja.js <league>`: stáhne item overview pro `UniqueWeapon, UniqueArmour, UniqueAccessory, UniqueFlask, UniqueJewel, UniqueMap, SkillGem` (`https://poe.ninja/poe1/api/economy/stash/current/item/overview?league=&type=`) a currency overview (ověř cestu, kandidát `https://poe.ninja/poe1/api/economy/stash/current/currency/overview?league=&type=Currency`), UA `poe1-uniq/1.0`, a vypíše počty řádků + klíče prvního řádku.
- [ ] **Step 3:** Spusť pro aktuální challenge ligu. Expected: každá kategorie > 0 řádků, žádná chyba. Zapiš do `docs/source/ninja-endpoints.md`: funkční URL, pole currency řádku (název, chaos hodnota, počet nabídek), pole gemů (`gemLevel`, `gemQuality`, `corrupted`), jak se pozná linkovaná / Foulborn / relic varianta, zda je Vinktar Square v `UniqueMap` a s jakým `mapTier`.
- [ ] **Step 4:** Ulož ořezané fixtures (jen řádky potřebné pro recepty z `docs/source/poeqol-recipe-extra-2026-12-16.json` + alespoň 1 linkovaná a 1 Foulborn varianta, pokud existují, + 10 nejlevnějších unique prstenů).
- [ ] **Step 5:** Commit `chore: scaffold project and poe.ninja fixtures`.

### Task 2: recipes.json

**Files:**
- Create: `recipes.json`, `test/recipes.test.js`

**Interfaces:**
- Produces schema:
  ```
  { "source": "...", "pools": { "<poolId>": { "category": "UniqueAccessory", "baseTypeEndsWith"?: "Ring", "names"?: [..], "gem"?: {"level":n,"quality":n,"corrupted":bool} } },
    "recipes": [ { "id": "kingmaker", "result": <Ref>, "inputs": [<Ref>], "note"?: "..." } ] }
  Ref = { "kind": "unique", "name": s, "baseType"?: s, "qty"?: n, "sub"?: s }
      | { "kind": "currency", "name": s, "qty"?: n }
      | { "kind": "gem", "name": s, "level": n, "quality": n, "corrupted": bool, "qty"?: n }
      | { "kind": "cheapest", "label": s, "pool": poolId, "qty": n }
      | { "kind": "manual", "id": s, "label": s, "default": n, "qty"?: n }
  ```
  `qty` výchozí 1. `sub` = text podmínky do UI (např. „20 % quality“, „uncorrupted“).

- [ ] **Step 1: Failing test** `test/recipes.test.js`:
  - `all poeqol unique results present`: množina `result.name` obsahuje všech 15 `uniques[].result` ze snapshotu + `Bitterdream`, `Replica Bitterdream`.
  - `combat focus has three variants`: 3 recepty s `result.name === "Combat Focus"` a `baseType` ∈ {`Crimson Jewel`,`Viridian Jewel`,`Cobalt Jewel`}.
  - `refs are valid`: každé `kind` z pěti hodnot, povinná pole dle schématu, `qty` kladné celé, každý `pool` existuje, `manual.id` unikátní, recipe `id` unikátní.
  - `loreweave needs 60 unique rings`: vstup `{kind:"cheapest", pool:"unique-rings", qty:60}`.
  - `names exist in fixtures`: každý `unique`/`gem`/`currency` název se najde v odpovídající fixture (kromě položek vyjmenovaných v testu jako `KNOWN_MISSING_IN_FIXTURE`, má být prázdné).
- [ ] **Step 2:** `node --test test/recipes.test.js` → FAIL (soubor chybí).
- [ ] **Step 3:** Sestav `recipes.json` ze snapshotu. Názvy podle poe.ninja (fixtures), ne podle poeqol. Rozhodnutí:
  - Bílé/rare podklady (Elegant Sword 20q, Onyx Amulet rare/any, Sharktooth Arrow Quiver) a magic Ruby/Sapphire/Topaz Ring → `manual` s odhadem (1–5c).
  - „Prismatic-tag skill gem, uncorrupted, 20 %“ → `cheapest` pool `prismatic-gems-20q` (seznam názvů ověř na poewiki).
  - Ice Bite / Glacial Hammer / Ice Spear 20 % → `gem` level 1 quality 20 corrupted false (pokud poe.ninja nemá lvl 1/20q, `gem` s nejnižším levelem, který existuje — zapiš do `note`).
  - The Goddess Bound 20 % q → `unique` se `sub`.
  - Vinktar Square → výsledek `unique` (podle zjištění z Task 1 případně `note` o tieru).
  - Do `source` uveď poeqol.com/recipes + poewiki a datum snapshotu; poznámky (`note`) přeber a přelož do češtiny.
- [ ] **Step 4:** `node --test test/recipes.test.js` → PASS.
- [ ] **Step 5:** Commit `feat: recipe data`.

### Task 3: lib/calc.js

**Files:**
- Create: `lib/calc.js`, `test/calc.test.js`

**Interfaces:**
- Consumes: schema z Task 2; `data` z Task 4.
- Produces (vše na objektu `Calc`):
  - `GREEN = 20`, `ORANGE = 5`
  - `refKey(ref) -> string`: `u:<name>` / `u:<name>|<baseType>`, `c:<name>`, `g:<name>|<level>|<quality>|<0|1>`, `p:<pool>`, `m:<id>`
  - `tierFor(listings: number|null, qty: number) -> 'green'|'orange'|'red'`
  - `priceRef(ref, data, overrides) -> { key, label, qty, unit: number|null, total: number|null, listings: number|null, tier, manual: bool, flags: string[], icon?, detailsId?, category? }`
  - `evaluateRecipe(recipe, data, overrides) -> { id, result: Priced, inputs: Priced[], cost: number|null, profit: number|null, profitDiv: number|null, tier, complete: bool, hasManual: bool }`
  - `data = { divine: number, prices: { [key]: { chaos, listings, icon?, detailsId?, category?, variants?, approx? } }, pools: { [poolId]: [{ name, chaos, listings }] /* vzestupně */ } }`
  - `overrides = { [manualId]: any }` (surové hodnoty z localStorage)

- [ ] **Step 1: Failing tests** `test/calc.test.js` (data jako inline objekty):
  - `tierFor`: `(25,1)→green`, `(20,1)→green`, `(19,1)→orange`, `(5,1)→orange`, `(4,1)→red`, `(null,1)→red`, `(30,60)→red`, `(100,60)→green`.
  - `priceRef unique`: `{chaos:100,listings:30}` → `unit 100, total 100, tier green`; `variants:3` → `flags` obsahuje `'variants'`; `approx:true` → `'approx'`.
  - `priceRef missing price`: neexistující klíč → `unit null, total null, tier red, flags ['missing']`.
  - `priceRef cheapest fills qty greedily`: pool `[{chaos:1,listings:2},{chaos:2,listings:3},{chaos:5,listings:100}]`, qty 4 → `total = 1*2+2*2 = 6`, `listings = 105`, tier `green`; qty 200 → `total null`, tier `red`, flags `['short']`.
  - `priceRef manual`: bez override → `unit = default, manual true`; override `"7"` → 7; override `""`, `"-3"`, `"abc"`, `null`, `NaN` → default.
  - `evaluateRecipe`: výsledek 300c (30 nab.), vstupy 100c (30) + 50c (8) + fusing 0.5c (500) → `cost 150.5`, `profit 149.5`, `profitDiv = profit / divine`, `tier orange`, `complete true`.
  - `evaluateRecipe incomplete`: jeden vstup bez ceny → `complete false`, `profit null`, `tier red`.
  - `evaluateRecipe manual`: s manual vstupem → `hasManual true`; manual vstupy nezhoršují `tier`.
  - `evaluateRecipe empty league`: `data = {divine:null, prices:{}, pools:{}}` → `complete false`, `profit null`, `profitDiv null`, žádná výjimka.
- [ ] **Step 2:** `node --test test/calc.test.js` → FAIL.
- [ ] **Step 3:** Implementuj `lib/calc.js` jako UMD (`(function(root){ ... if (typeof module!=='undefined') module.exports=Calc; else root.Calc=Calc; })(this)`). Recept `tier` = nejhorší z výsledku a ne-manual vstupů. `profitDiv` `null`, když chybí `divine`.
- [ ] **Step 4:** `node --test test/calc.test.js` → PASS.
- [ ] **Step 5:** Commit `feat: recipe profit and reliability calculation`.

### Task 4: lib/ninja.js

**Files:**
- Create: `lib/ninja.js`, `test/ninja.test.js`

**Interfaces:**
- Consumes: `recipes.json`, `Calc.refKey`, fixtures, `docs/source/ninja-endpoints.md`.
- Produces:
  - `ITEM_CATEGORIES: string[]` (ověřené v Task 1)
  - `async fetchRawLeague(league, fetchJson) -> { items: { [category]: lines[] }, currency: lines[], errors: string[] }` — `fetchJson(url) -> Promise<object>` injektovaný; chyba jedné kategorie jde do `errors`, ostatní pokračují.
  - `extractPrices(raw, recipesDoc) -> { divine, prices, pools }` (tvar `data` z Task 3)
  - `fetchJsonHttps(url) -> Promise<object>` — https GET s UA `poe1-uniq/1.0`, timeout 15 s, následuje redirect (jako heist `server.js:70-100`).

- [ ] **Step 1: Failing tests** `test/ninja.test.js` (raw sestavené z fixtures):
  - `prices every recipe ref present in fixtures`: pro každý `unique`/`gem`/`currency` ref všech receptů existuje `prices[refKey(ref)]` s `chaos > 0`.
  - `unique ignores linked and foulborn`: syntetické řádky `{name:"X", chaosValue:500, links:6}`, Foulborn varianta 1c, normální 40c → `chaos 40`; jen linkovaná + Foulborn → klíč chybí.
  - `unique counts variants`: dva ne-linkované řádky téhož jména 40c a 60c → `chaos 40, variants 2`.
  - `gem exact and approx`: přesná shoda level/quality/corrupted → bez `approx`; chybí přesná, existuje lvl 20/q 20 stejné corrupted → nejlevnější z variant s level ≥ a quality ≥ požadovaným, `approx true`.
  - `pool unique-rings`: pole seřazené vzestupně podle `chaos`, jen unique s baseType končícím na `Ring`, bez linků/Foulborn.
  - `divine rate`: `divine` = chaos hodnota `Divine Orb` z currency fixture; `prices['c:Chaos Orb'].chaos === 1`.
  - `empty league`: všechny `lines: []` → `{divine:null, prices:{} (kromě Chaos Orb), pools:{unique-rings:[]...}}`, bez výjimky.
  - `fetchRawLeague partial failure`: fake `fetchJson` hodí chybu pro `SkillGem` → `errors.length === 1`, ostatní kategorie naplněné.
- [ ] **Step 2:** `node --test test/ninja.test.js` → FAIL.
- [ ] **Step 3:** Implementuj. `extractPrices` projde jen refy z receptů a pooly (ne celou poe.ninja), u každé ceny uloží `listings` (`listingCount`, u currency pole zjištěné v Task 1), `icon`, `detailsId`, `category`.
- [ ] **Step 4:** `node --test test/ninja.test.js` → PASS.
- [ ] **Step 5:** Commit `feat: poe.ninja fetch and price extraction`.

### Task 5: lib/service.js

**Files:**
- Create: `lib/service.js`, `test/service.test.js`

**Interfaces:**
- Consumes: `fetchRawLeague`, `extractPrices` z Task 4.
- Produces:
  - `CACHE_TTL = 3600000`
  - `cacheFileName(league) -> string` — `<sanitized>.json`, povolené `[A-Za-z0-9_-]`, ostatní → `_`, nikdy neobsahuje `/`, `\`, `..`.
  - `createPriceService({ cacheDir, fetchJson, recipesDoc, now = Date.now }) -> { getPrices(league): Promise<Payload>, cacheStatus(league): { fresh: bool, timestamp: number|null } }`
  - `Payload = { league, timestamp, data, errors: string[], stale: bool }`; při úplném selhání bez cache `getPrices` rejectne `Error` s `.status = 502`.

- [ ] **Step 1: Failing tests** `test/service.test.js` (dočasný adresář přes `fs.mkdtempSync(os.tmpdir())`, fake `fetchJson` počítá volání):
  - `cacheFileName`: `"Mirage" → "Mirage.json"`, `"Hardcore Mirage" → "Hardcore_Mirage.json"`, `"../x"` → bez `..` a `/`.
  - `fresh cache served without fetch`: druhé volání do TTL → počet fetchů nezměněn.
  - `expired cache refetches`: `now` posunuté o TTL+1 → nový fetch.
  - `concurrent calls dedupe`: `Promise.all([getPrices('L'), getPrices('L')])` → fetch každé kategorie jen jednou.
  - `stale on error`: cache existuje a je prošlá, fetch všech kategorií selže → payload se `stale: true` a starými daty.
  - `no cache and all fail`: reject se `status 502`.
  - `partial errors cached`: jedna kategorie selže → payload `errors.length 1`, `stale false`, uložen.
- [ ] **Step 2:** `node --test test/service.test.js` → FAIL.
- [ ] **Step 3:** Implementuj. „Všechny kategorie selhaly“ = `errors.length === ITEM_CATEGORIES.length + 1`. Selhání zápisu cache jen zalogovat.
- [ ] **Step 4:** `node --test test/service.test.js` → PASS.
- [ ] **Step 5:** Commit `feat: cached price service`.

### Task 6: server.js

**Files:**
- Create: `server.js`, `test/server.test.js`

**Interfaces:**
- Consumes: `createPriceService`, `fetchJsonHttps`.
- Produces: `createServer({ service, fetchJson, rootDir }) -> http.Server`; při `require.main === module` naslouchá na `PORT`.
  - `GET /api/leagues` → proxy `https://www.pathofexile.com/api/trade/data/leagues` (jako heist)
  - `GET /api/cache-status?league=` → `service.cacheStatus`
  - `GET /api/prices?league=` → `Payload`; chybějící `league` → 400; chyba se `.status` → ten status a `{error}`
  - `GET /recipes.json`, `/lib/calc.js`, `/` → statika; cesta mimo `rootDir` nebo segment začínající `.` → 403 (heist `server.js` static část)

- [ ] **Step 1: Failing tests** `test/server.test.js` (server na portu 0, fake service):
  - `/api/prices?league=Mirage` → 200, JSON s `data`.
  - `/api/prices` bez ligy → 400.
  - service rejectne se `status 502` → 502 a `{error}`.
  - `/lib/calc.js` → 200, `content-type` obsahuje `javascript`.
  - `/.git/config` a `/..%2fserver.js` → 403.
- [ ] **Step 2:** `node --test test/server.test.js` → FAIL.
- [ ] **Step 3:** Implementuj (převezmi strukturu heist `server.js`, bez Replica/Experimented logiky).
- [ ] **Step 4:** `npm test` → všechny testy PASS.
- [ ] **Step 5:** `node server.js` a `curl -s "http://localhost:3000/api/prices?league=<aktuální liga>" | head -c 500` → JSON s `data.prices`, `errors: []`.
- [ ] **Step 6:** Commit `feat: http server`.

### Task 7: index.html

**Files:**
- Create: `index.html`, `CurrencyRerollRare.png` (zkopíruj z heist)

**Interfaces:**
- Consumes: `/api/leagues`, `/api/cache-status`, `/api/prices`, `/recipes.json`, `window.Calc` (`<script src="/lib/calc.js">`).
- localStorage klíč `poe1-uniq:overrides` = `{ [manualId]: string }`.

- [ ] **Step 1:** Postav UI podle náčrtu ve specu (sekce „UI“), vzhled podle `heist/index.html`:
  - horní lišta: liga (předvyplněná challenge ligou), „Načíst ceny“ (zakázané po zbytek TTL jako v heist), stáří cache, hledání, min. zisk (chaos), checkbox „jen spolehlivé“ (skryje `tier !== 'green'` a `complete === false`), řazení (zisk ↓ výchozí, zisk ↑, název).
  - karta receptu: ikona + název výsledku, cena a počet nabídek, vstupy (ikona, `qty ×`, cena, počet nabídek, `sub`, značky `víc variant` / `přibližně` / `chybí cena` / `málo nabídek`), u `manual` input pole (změna → přepočet + uložení), zisk v chaos a divine (zelená/červená barva), štítek spolehlivosti (zelená/oranžová/červená + samostatná značka „ručně“ při `hasManual`), „neúplné“ místo zisku při `complete false`, poznámka, odkazy na poe.ninja (`https://poe.ninja/poe1/economy/<league-slug>/<category-slug>/<detailsId>` — ověř tvar podle heist).
  - `stale: true` nebo neprázdné `errors` → žlutý pruh s textem.
- [ ] **Step 2:** `node server.js`, otevři `http://localhost:3000`, ověř: načtení ceny pro aktuální ligu; Kingmaker/Duskdawn mají zisk; Loreweave ukazuje 60× prsteny; změna ruční ceny u Hyrri's Bite přepočítá zisk a přežije reload; „jen spolehlivé“ filtruje; neexistující liga → chybová hláška, ne bílá stránka.
- [ ] **Step 3:** Commit `feat: recipes UI`.

### Task 8: Dokumentace a předání k nasazení

**Files:**
- Create: `README.md`, `CLAUDE.md`

- [ ] **Step 1:** `README.md` (co to je, `node server.js`, `npm test`, zdroj receptů poeqol/poewiki) a `CLAUDE.md` (architektura podle File Structure, jak aktualizovat `recipes.json`, Render: dočasná cache, cold start).
- [ ] **Step 2:** `docker compose up -d` → `curl -s localhost:3000/api/cache-status?league=Standard` vrací JSON; `docker compose down`.
- [ ] **Step 3:** Commit `docs: readme and claude.md`.
- [ ] **Step 4:** Zeptej se uživatele na založení GitHub repa `knedle/poe1-uniq` (veřejné/soukromé) a push; Render službu (Web Service, `node server.js`, auto-deploy z `main`) zakládá uživatel v dashboardu. Po nasazení doplň URL do README, CLAUDE.md a User-Agentu, commit.
