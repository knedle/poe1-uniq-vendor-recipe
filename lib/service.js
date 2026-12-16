// Price service: per-league file cache with TTL, in-flight de-duplication and stale-on-error.
const fs = require('fs');
const path = require('path');
const { ITEM_CATEGORIES, fetchRawLeague, extractPrices } = require('./ninja.js');

const CACHE_TTL = 60 * 60 * 1000;
const ERROR_TTL = 5 * 60 * 1000; // payloads with failed sources are retried sooner
const ALL_SOURCES = ITEM_CATEGORIES.length + 1; // + currency exchange

function cacheFileName(league) {
  return String(league).replace(/[^A-Za-z0-9_-]/g, '_') + '.json';
}

function createPriceService({ cacheDir, fetchJson, recipesDoc, now = Date.now }) {
  const inFlight = new Map();
  try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (e) { console.warn('Cache dir unavailable:', e.message); }

  const cachePath = league => path.join(cacheDir, cacheFileName(league));

  function readCache(league) {
    try { return JSON.parse(fs.readFileSync(cachePath(league), 'utf8')); } catch (e) { return null; }
  }

  const ttlOf = c => (c.errors && c.errors.length ? ERROR_TTL : CACHE_TTL);
  const isFresh = c => !!c && now() - c.timestamp < ttlOf(c);

  function cacheStatus(league) {
    const c = readCache(league);
    return { fresh: isFresh(c), timestamp: c ? c.timestamp : null };
  }

  async function refresh(league) {
    const raw = await fetchRawLeague(league, fetchJson);
    if (raw.errors.length >= ALL_SOURCES) {
      const old = readCache(league);
      if (old) return { ...old, stale: true, errors: raw.errors, ttl: ERROR_TTL };
      const err = new Error(`poe.ninja nedostupné: ${raw.errors.join('; ')}`);
      err.status = 502;
      throw err;
    }
    const payload = { league, timestamp: now(), data: extractPrices(raw, recipesDoc), errors: raw.errors };
    try { fs.writeFileSync(cachePath(league), JSON.stringify(payload)); } catch (e) { console.warn('Cache write failed:', e.message); }
    return { ...payload, stale: false, ttl: ttlOf(payload) };
  }

  function getPrices(league) {
    const c = readCache(league);
    if (isFresh(c)) return Promise.resolve({ ...c, stale: false, ttl: ttlOf(c) });
    if (!inFlight.has(league)) {
      const p = refresh(league).finally(() => inFlight.delete(league));
      inFlight.set(league, p);
    }
    return inFlight.get(league);
  }

  return { getPrices, cacheStatus };
}

module.exports = { CACHE_TTL, ERROR_TTL, cacheFileName, createPriceService };
