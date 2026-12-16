// poe.ninja access and extraction of the prices recipes need.
// Endpoints verified in docs/source/ninja-endpoints.md.
const http = require('http');
const https = require('https');
const Calc = require('./calc.js');

const USER_AGENT = 'poe1-uniq/1.0 (https://poe1-uniq-vendor-recipe.onrender.com/)';
const FETCH_TIMEOUT = 15000;
const ITEM_CATEGORIES = ['UniqueWeapon', 'UniqueArmour', 'UniqueAccessory', 'UniqueFlask', 'UniqueJewel', 'UniqueMap', 'SkillGem'];
const UNIQUE_CATEGORIES = ITEM_CATEGORIES.filter(c => c.startsWith('Unique'));
const ITEM_URL = 'https://poe.ninja/poe1/api/economy/stash/current/item/overview';
const EXCHANGE_URL = 'https://poe.ninja/poe1/api/economy/exchange/current/overview';
const IMAGE_BASE = 'https://web.poecdn.com';

function fetchJsonHttps(targetUrl, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Too many redirects'));
    const client = targetUrl.startsWith('http:') ? http : https;
    const req = client.get(targetUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      timeout: FETCH_TIMEOUT,
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(fetchJsonHttps(new URL(res.headers.location, targetUrl).toString(), redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => (body += c));
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(new Error('Invalid JSON')); }
      });
      res.on('error', reject);
      res.on('close', () => { if (!res.complete) reject(new Error('Upstream aborted')); });
    });
    // Overall deadline: the socket idle timeout alone does not cover every stall.
    const deadline = setTimeout(() => req.destroy(new Error('Upstream timeout')), FETCH_TIMEOUT * 2);
    req.on('close', () => clearTimeout(deadline));
    req.on('timeout', () => req.destroy(new Error('Upstream timeout')));
    req.on('error', reject);
  });
}

async function fetchRawLeague(league, fetchJson) {
  const q = encodeURIComponent(league);
  const items = {};
  const errors = [];
  let currency = { items: [], lines: [] };
  await Promise.all([
    ...ITEM_CATEGORIES.map(async cat => {
      try {
        const d = await fetchJson(`${ITEM_URL}?league=${q}&type=${cat}`);
        items[cat] = (d && d.lines) || [];
      } catch (e) {
        items[cat] = [];
        errors.push(`${cat}: ${e.message}`);
      }
    }),
    (async () => {
      try {
        const d = await fetchJson(`${EXCHANGE_URL}?league=${q}&type=Currency`);
        currency = { items: (d && d.items) || [], lines: (d && d.lines) || [] };
      } catch (e) {
        errors.push(`Currency: ${e.message}`);
      }
    })(),
  ]);
  return { items, currency, errors };
}

const isPlainUnique = l => !(l.links > 0) && !String(l.name || '').startsWith('Foulborn ')
  && !String(l.detailsId || '').startsWith('foulborn-') && !/foulborn/i.test(l.variant || '');

const toPrice = (l, category) => ({
  chaos: l.chaosValue, listings: l.listingCount ?? null, icon: l.icon, detailsId: l.detailsId, category,
});

function priceUnique(raw, ref) {
  const matches = [];
  for (const cat of UNIQUE_CATEGORIES) {
    for (const l of raw.items[cat] || []) {
      if (l.name === ref.name && (!ref.baseType || l.baseType === ref.baseType) && isPlainUnique(l)) matches.push([l, cat]);
    }
  }
  if (!matches.length) return null;
  matches.sort((a, b) => a[0].chaosValue - b[0].chaosValue);
  const [l, cat] = matches[0];
  return { ...toPrice(l, cat), variants: matches.length };
}

const gemQ = l => l.gemQuality || 0;
const gemC = l => !!l.corrupted;

function priceGem(raw, ref) {
  const same = (raw.items.SkillGem || []).filter(l => l.name === ref.name && gemC(l) === ref.corrupted);
  const exact = same.filter(l => l.gemLevel === ref.level && gemQ(l) === ref.quality);
  if (exact.length) return toPrice(exact.sort((a, b) => a.chaosValue - b.chaosValue)[0], 'SkillGem');
  const above = same.filter(l => l.gemLevel >= ref.level && gemQ(l) >= ref.quality).sort((a, b) => a.chaosValue - b.chaosValue);
  return above.length ? { ...toPrice(above[0], 'SkillGem'), approx: true } : null;
}

function currencyIndex(raw) {
  const byId = new Map((raw.currency.lines || []).map(l => [l.id, l]));
  const byName = new Map();
  for (const it of raw.currency.items || []) {
    const l = byId.get(it.id);
    if (!l) continue;
    byName.set(it.name, {
      chaos: l.primaryValue,
      listings: l.primaryValue > 0 ? Math.round((l.volumePrimaryValue || 0) / l.primaryValue) : null,
      icon: it.image ? IMAGE_BASE + it.image : undefined,
      detailsId: it.detailsId,
      category: 'Currency',
    });
  }
  return byName;
}

function buildPool(raw, def) {
  const lines = raw.items[def.category] || [];
  let picked;
  if (def.category === 'SkillGem') {
    const names = new Set(def.names || []);
    picked = lines.filter(l => names.has(l.name) && gemQ(l) >= def.gem.quality && gemC(l) === def.gem.corrupted);
  } else {
    picked = lines.filter(l => isPlainUnique(l)
      && (!def.baseTypeEndsWith || String(l.baseType || '').endsWith(def.baseTypeEndsWith))
      && (!def.names || def.names.includes(l.name)));
  }
  return picked.map(l => ({ name: l.name, chaos: l.chaosValue, listings: l.listingCount || 0 }))
    .filter(p => p.chaos > 0)
    .sort((a, b) => a.chaos - b.chaos);
}

function extractPrices(raw, recipesDoc) {
  const prices = {};
  const currency = currencyIndex(raw);
  for (const [name, p] of currency) if (name === 'Chaos Orb') prices['c:Chaos Orb'] = p;
  for (const r of recipesDoc.recipes) {
    for (const ref of [r.result, ...r.inputs]) {
      const key = Calc.refKey(ref);
      let p = null;
      if (ref.kind === 'unique') p = priceUnique(raw, ref);
      else if (ref.kind === 'gem') p = priceGem(raw, ref);
      else if (ref.kind === 'currency') p = currency.get(ref.name) || null;
      if (p) prices[key] = p;
    }
  }
  const pools = {};
  for (const [id, def] of Object.entries(recipesDoc.pools || {})) pools[id] = buildPool(raw, def);
  const div = currency.get('Divine Orb');
  return { divine: div ? div.chaos : null, prices, pools };
}

module.exports = { USER_AGENT, ITEM_CATEGORIES, fetchJsonHttps, fetchRawLeague, extractPrices };
