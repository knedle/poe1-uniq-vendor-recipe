# Nasazení — poe1-uniq-vendor-recipe

Všechny PoE1 weby (heist, poe-dust, poe1-uniq-vendor-recipe) se nasazují stejně:

| | |
|---|---|
| Hosting | Render (jeden workspace), projekt **My project / Production** |
| Služba | `poe1-uniq-vendor-recipe` → https://poe1-uniq-vendor-recipe.onrender.com/ |
| Zdroj | GitHub `knedle/poe1-uniq-vendor-recipe`, větev `main` (Render GitHub App má k repu přístup) |
| Runtime | Docker (`Dockerfile` v kořeni repa) |
| Instance | **Free**, Frankfurt (EU Central) |
| Auto-deploy | **On Commit** — každý push do `main` se nasadí sám (build ~40 s) |
| Disk | dočasný — `cache/` nepřežije redeploy ani uspání; free instance po ~15 min nečinnosti usíná (první požadavek ~50 s) |

## Kontrola, že nasazování funguje
1. Push do `main`.
2. Render → služba → *Deploys*: nový deploy s triggerem **New commit**, stav *Deploy succeeded*.
3. Web odpovídá na nové verzi.

## Nová služba podle stejného vzoru
1. GitHub → Settings → Applications → **Render** → Configure → přidat repo do *Only select repositories* → Save.
2. Render → New → Web Service → repo → Language **Docker**, Branch `main`, Region Frankfurt, Instance **Free**, Auto-Deploy **On Commit**.
3. Službu přesunout do **My project / Production** (Overview → zaškrtnout → Move).
