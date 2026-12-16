// Usage: node scripts/probe-ninja.js <league> [outDir]
// Downloads raw poe.ninja overviews used by the app and prints a summary.
const https = require('https');
const fs = require('fs');
const path = require('path');

const UA = 'poe1-uniq/1.0 (https://poe1-uniq-vendor-recipe.onrender.com/)';
const ITEM_TYPES = ['UniqueWeapon', 'UniqueArmour', 'UniqueAccessory', 'UniqueFlask', 'UniqueJewel', 'UniqueMap', 'SkillGem'];
const BASE = 'https://poe.ninja/poe1/api/economy/stash/current';

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(get(new URL(res.headers.location, url).toString()));
      }
      let body = '';
      res.on('data', c => (body += c));
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} ${url}`));
        try { resolve(JSON.parse(body)); } catch (e) { reject(new Error(`bad JSON ${url}`)); }
      });
    }).on('error', reject);
  });
}

(async () => {
  const league = process.argv[2];
  const outDir = process.argv[3];
  if (!league) { console.error('league required'); process.exit(1); }
  const jobs = ITEM_TYPES.map(t => [t, `${BASE}/item/overview?league=${encodeURIComponent(league)}&type=${t}`]);
  jobs.push(['Exchange', `https://poe.ninja/poe1/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=Currency`]);
  for (const [name, url] of jobs) {
    try {
      const d = await get(url);
      const lines = d.lines || [];
      console.log(`${name}: ${lines.length} lines; keys: ${Object.keys(lines[0] || {}).join(',')}`);
      if (outDir) fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(d));
    } catch (e) {
      console.log(`${name}: ERROR ${e.message}`);
    }
  }
})();
