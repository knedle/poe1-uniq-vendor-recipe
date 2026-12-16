# poe1-uniq — ekonomika vendor receptů na unique předměty

Datum: 2026-12-16

## Záměr

Web, který na jedno kliknutí zjistí, jestli se v aktuální lize vyplatí **nakoupit vstupy
vendor receptu na trhu, slepit je u vendora a prodat výsledný unique**. U každého receptu
ukáže cenu vstupů, cenu výsledku, zisk a **spolehlivost** (dá se to opravdu nakoupit/prodat
za tu cenu?). Vzorem je projekt `E:\docker\heist` (poe1-heist-replica-prices).

## Cíle

- Seznam všech vendor receptů, jejichž výsledkem je unique (zdroj: poeqol.com/recipes,
  soubor `https://poeqol.com/data/recipe-extra.json`, sekce `uniques` + Bitterdream a
  Replica Bitterdream ze sekce `gems`) — cca 17 receptů.
- Ceny vstupů i výstupů z poe.ninja pro zvolenou ligu, výpočet:
  `zisk = cena výsledku − Σ cena vstupů` (chaos, s přepočtem na divine).
- Ukazatel spolehlivosti u každé položky (`listingCount` z poe.ninja) a u receptu jako
  celku (= nejhůř obchodovatelná položka). Filtr „skrýt nespolehlivé“.
- Řazení podle zisku, hledání podle názvu, filtr min. zisku.

## Ne-cíle

- Ostatní vendor recepty (chaos/regal sety, kvalitní currency, gem swapy, které nedávají unique).
- Historie cen, grafy, notifikace.
- Přihlašování, ukládání dat uživatelů na serveru.

## Anti-cíle (selhání, i kdyby to technicky běželo)

- Recept ukáže velký zisk, protože vstup/výstup má cenu z 1–2 nabídek, a nic na to neupozorní.
- Tichá nula: vstup bez ceny se započte jako 0 a recept vypadá výdělečně. Nenaceněný vstup
  musí být vidět a recept označený jako neúplný.

## Omezení

- Node.js bez závislostí, stejně jako `heist` (`node server.js`, port 3000 / `$PORT`).
- poe.ninja nemá CORS → data musí jít přes vlastní server.
- Nasazení na Render, auto-deploy z GitHubu (nový repo, např. `knedle/poe1-uniq`);
  souborový systém Renderu je dočasný, instance usíná → cache v `cache/` je jen best-effort.
- HTTP požadavky ven: User-Agent jen s názvem projektu a URL webu, žádné osobní údaje.

## Zvolené řešení a alternativy

| Varianta | Popis | Proč ne / proč ano |
|---|---|---|
| **A) Kopie heist (zvoleno)** | Node server proxy na poe.ninja + hodinová file cache, jeden `index.html`, Render | Odpovídá „na klik“, známý kód, ruční přepisy cen jdou počítat v prohlížeči. Cena: cold start Renderu. |
| B) Statický web + GitHub Action | Action každou hodinu uloží JSON, GitHub Pages | Data až hodinu stará, liga natvrdo, nový deploy model. |
| C) Čistě klientská stránka | Prohlížeč volá poe.ninja | Nefunguje — poe.ninja neposílá CORS hlavičky. |

Uživatel vybral A s nasazením na Render.

## Návrh

### Soubory

- `server.js` — převzatý z `heist`: `/api/leagues`, `/api/cache-status`, statické soubory,
  nový `/api/prices?league=` (viz níže).
- `recipes.json` — vlastní kopie receptů (ne živé čtení z poeqol: jejich soubor je interní
  a může se změnit; navíc potřebujeme mapování na poe.ninja). V hlavičce odkaz/poděkování
  poeqol.com a poewiki.
- `index.html` — SPA s inline CSS/JS, vizuálně ve stylu `heist`.
- `Dockerfile`, `docker-compose.yml`, `package.json`, `README.md`, `CLAUDE.md` jako v `heist`.

### Data receptu (`recipes.json`)

Každý recept: `result` (odkaz na položku), `inputs[]` (každý s `qty`), `note`, volitelně
`variants` (Combat Focus má 3 výsledky podle dvojice prstenů → 3 řádky).

Typy položek (`kind`) a jak se naceňují:

| kind | příklad | zdroj ceny |
|---|---|---|
| `unique` | Soul Taker, Primordial Might | poe.ninja item overview (UniqueWeapon/Armour/Accessory/Jewel/Flask/Map), varianta **bez linků**, ne Foulborn/relic |
| `currency` | Orb of Fusing, Orb of Chance | poe.ninja currency overview |
| `gem` | Ice Bite 20 % q, Lightning Warp lvl 20 corrupted, support gemy lvl 1 | poe.ninja SkillGem, výběr dle `gemLevel`/`gemQuality`/`corrupted`; když přesná varianta chybí, nejbližší levnější + varování |
| `cheapest` | „60× libovolný unique prsten“, „Prismatic skill gem 20 % q“, „Ruby/Sapphire/Topaz Ring“ | min. cena z definované množiny položek, × qty |
| `manual` | bílý Elegant Sword 20 % q, rare Onyx Amulet, bílý Sharktooth Arrow Quiver | výchozí odhad v `recipes.json`, uživatel přepíše v UI; označeno jako ruční |

### Server `/api/prices?league=`

Stáhne paralelně potřebné poe.ninja kategorie, z nich vybere **jen položky, které recepty
používají** (+ množiny pro `cheapest`), uloží `cache/<league>.json` s `{timestamp, items, errors}`,
TTL 1 h. Výpočet zisku dělá klient (kvůli ručním přepisům).

### Spolehlivost

Pro každou položku z `listingCount` poe.ninja tři stupně (výchozí návrh, laditelné konstanty):
- zelená ≥ 20 nabídek, oranžová 5–19, červená < 5, nebo cena chybí, nebo nabídek je méně než potřebné `qty`.
Recept má stupeň nejhorší položky. `manual` položky mají vlastní značku „ručně“ a recept tím
nikdy není „zelený bez výhrad“.

### UI (náčrt)

```
[Liga ▾] [Načíst ceny]  cache: 12 min        hledat [____]  min zisk [__]c  [x] jen spolehlivé
┌──────────────────────────────────────────────────────────────────────────────┐
│ ● Kingmaker               výsledek 820c (45 nab.)       zisk +210c  ● zelená │
│   Soul Taker 450c (31) + Heartbreaker 155c (12) + Orb of Fusing 0.3c         │
│   pozn.: Corrupted items cannot be used.                                     │
├──────────────────────────────────────────────────────────────────────────────┤
│ ● Hyrri's Bite            výsledek 3c (60 nab.)         zisk −2c   ● ručně   │
│   Sharktooth Quiver [1]c ✎ + Onyx Amulet (rare) [2]c ✎ + Rain of Arrows ...   │
└──────────────────────────────────────────────────────────────────────────────┘
```
Karta: ikona výsledku, výsledek s cenou a počtem nabídek, seznam vstupů (ikona, cena × qty,
počet nabídek, editovatelné pole u `manual`), zisk v chaos/divine, štítek spolehlivosti,
poznámka z receptu, odkazy na poe.ninja. Ruční ceny se pamatují v `localStorage`.

## Rozhodnutí doplněná po kontrole (moje volby, k odsouhlasení)

- **Zdroj receptů:** snapshot souboru poeqol je uložen v
  `docs/source/poeqol-recipe-extra-2026-12-16.json`; `recipes.json` se z něj sestaví ručně
  (sekce `uniques` + Bitterdream, Replica Bitterdream). Při implementaci je povoleno
  ověřit/porovnat s poewiki a stáhnout vzorek z poe.ninja.
- **Liga:** výchozí aktuální challenge liga (softcore trade), jako v `heist`; výběr dalších
  lig ze `/api/leagues`.
- **poe.ninja endpointy:** stejné schéma jako `heist` (`/poe1/api/economy/stash/current/item/overview`
  pro uniques a SkillGem; currency přes odpovídající currency overview) — při implementaci
  ověřit reálným dotazem.
- **Spolehlivost vs. množství:** položka s `qty` > 1 je červená, když `listingCount < qty`
  (platí hlavně pro 60 unique prstenů). Pro `cheapest` se nebere jen nejlevnější položka,
  ale nejlevnějších N kusů napříč množinou tak, aby pokryly `qty` (součet cen, spolehlivost
  podle pokrytí).
- **Ceny:** `chaosValue` z poe.ninja bez přirážek a poplatků. Vstup vyžadující corrupted /
  specifický stav se nacení běžnou cenou a v UI má poznámku.
- **Varianty unique:** z ne-linkovaných, ne-Foulborn/relic variant se bere nejlevnější;
  pokud jich je víc, položka má štítek „víc variant“.
- **Server:** de-duplikace souběžných stahování a při chybě poe.ninja vrátit starou cache
  s varováním.
- **Repo a nasazení:** `git init` lokálně. Založení GitHub repa a služby na Renderu se před
  provedením potvrdí s uživatelem (zveřejňující krok).

## Ponecháno na implementaci

- Přesné mapování každého názvu na poe.ninja kategorii a variantu (ověřit proti reálným datům).
- Výchozí hodnoty pro `manual` vstupy.
- Kurz chaos→divine z currency overview.
- Zda poe.ninja má Vinktar Square (unique mapa) a jak řešit tier mapy.
