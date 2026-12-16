# poe.ninja — ověřené endpointy (2026-12-16, liga Covens)

User-Agent: `poe1-uniq/1.0`.

## Itemy
`https://poe.ninja/poe1/api/economy/stash/current/item/overview?league=<league>&type=<Type>`
Typy: `UniqueWeapon, UniqueArmour, UniqueAccessory, UniqueFlask, UniqueJewel, UniqueMap, SkillGem`.
Odpověď `{ lines: [...] }`. Pole: `name, baseType, variant, links, chaosValue, listingCount, icon, detailsId`.

- Linkovaná varianta: pole `links` (5/6), `detailsId` končí `-5l`/`-6l`.
- Foulborn: `name` začíná `Foulborn ` (+ `mutatedModifiers`).
- Relic: `detailsId` začíná `relic-` (např. Relic of the Pact) — jiný název, nekoliduje.
- Gemy: `gemLevel`, `gemQuality` (chybí = 0), `corrupted` (chybí = false). Varianty jsou hrubé:
  1/0, 1/20, 1/23c, 20/0, 20/20, 20/23c, 21/0c, 21/20c, 20/0c… Level 10 neexistuje.
- Vinktar Square: `UniqueMap`, baseType `Map (Tier 10)`, detailsId `the-vinktar-square-t0`.
- Star of Wraeclast: na poe.ninja není.
- `Chance to Ignite Support` na poe.ninja není (gem v aktuální hře nejspíš neexistuje).
- Unique s `variant` (např. Foulborn varianty) — u receptových itemů jsme variantu neviděli.

## Currency
Starý `.../stash/current/currency/overview?type=Currency` vrací jen ~18 položek (chybí Orb of Chance, Alteration) — NEPOUŽÍVAT.

Použít: `https://poe.ninja/poe1/api/economy/exchange/current/overview?league=<league>&type=Currency`
Odpověď `{ core: { rates: { divine } }, items: [{ id, name, image, detailsId }], lines: [{ id, primaryValue, volumePrimaryValue, ... }] }`.
- Cena v chaos = `lines[].primaryValue` (Chaos Orb = 1). Párování `items[].id` ↔ `lines[].id`, název v `items[].name`.
- `image` je relativní — prefix `https://web.poecdn.com`.
- Počet nabídek neexistuje; `volumePrimaryValue` = denní objem v chaos.
