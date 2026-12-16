const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CACHE_TTL, cacheFileName, createPriceService } = require('../lib/service.js');

const recipesDoc = { pools: {}, recipes: [{ id: 'x', result: { kind: 'unique', name: 'X' }, inputs: [{ kind: 'unique', name: 'X' }] }] };

function setup({ fail = () => false } = {}) {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poe1-uniq-'));
  let t = 1_000_000;
  const counts = {};
  const fetchJson = async url => {
    const type = url.includes('/exchange/') ? 'Currency' : new URL(url).searchParams.get('type');
    counts[type] = (counts[type] || 0) + 1;
    await new Promise(r => setTimeout(r, 5));
    if (fail(type)) throw new Error(`down ${type}`);
    if (type === 'Currency') return { items: [{ id: 'divine', name: 'Divine Orb' }], lines: [{ id: 'divine', primaryValue: 200, volumePrimaryValue: 2000 }] };
    if (type === 'UniqueWeapon') return { lines: [{ name: 'X', chaosValue: 10, listingCount: 30 }] };
    return { lines: [] };
  };
  const service = createPriceService({ cacheDir, fetchJson, recipesDoc, now: () => t });
  return { service, counts, cacheDir, advance: ms => { t += ms; } };
}

test('CACHE_TTL is one hour', () => {
  assert.strictEqual(CACHE_TTL, 3600000);
});

test('cacheFileName', () => {
  assert.strictEqual(cacheFileName('Mirage'), 'Mirage.json');
  assert.strictEqual(cacheFileName('Hardcore Mirage'), 'Hardcore_Mirage.json');
  const evil = cacheFileName('../x');
  assert.ok(!evil.includes('..') && !evil.includes('/') && !evil.includes('\\'), evil);
});

test('fresh cache served without fetch', async () => {
  const { service, counts } = setup();
  const a = await service.getPrices('L');
  assert.strictEqual(a.data.prices['u:X'].chaos, 10);
  assert.strictEqual(a.stale, false);
  assert.strictEqual(a.league, 'L');
  await service.getPrices('L');
  assert.strictEqual(counts.UniqueWeapon, 1);
  assert.deepStrictEqual(service.cacheStatus('L').fresh, true);
});

test('cache survives a new service instance', async () => {
  const { service, cacheDir, counts } = setup();
  await service.getPrices('L');
  const again = createPriceService({ cacheDir, fetchJson: async () => { throw new Error('no'); }, recipesDoc, now: () => 1_000_000 });
  const p = await again.getPrices('L');
  assert.strictEqual(p.data.prices['u:X'].chaos, 10);
  assert.strictEqual(counts.UniqueWeapon, 1);
});

test('expired cache refetches', async () => {
  const { service, counts, advance } = setup();
  await service.getPrices('L');
  advance(CACHE_TTL + 1);
  assert.strictEqual(service.cacheStatus('L').fresh, false);
  await service.getPrices('L');
  assert.strictEqual(counts.UniqueWeapon, 2);
});

test('concurrent calls dedupe', async () => {
  const { service, counts } = setup();
  await Promise.all([service.getPrices('L'), service.getPrices('L')]);
  assert.strictEqual(counts.UniqueWeapon, 1);
  assert.strictEqual(counts.Currency, 1);
});

test('stale on error', async () => {
  let down = false;
  const { service, advance } = setup({ fail: () => down });
  await service.getPrices('L');
  advance(CACHE_TTL + 1);
  down = true;
  const p = await service.getPrices('L');
  assert.strictEqual(p.stale, true);
  assert.strictEqual(p.data.prices['u:X'].chaos, 10);
  assert.ok(p.errors.length > 0);
});

test('no cache and all fail', async () => {
  const { service } = setup({ fail: () => true });
  await assert.rejects(service.getPrices('L'), e => e.status === 502);
});

test('partial errors cached', async () => {
  const { service, counts } = setup({ fail: t => t === 'SkillGem' });
  const p = await service.getPrices('L');
  assert.strictEqual(p.errors.length, 1);
  assert.strictEqual(p.stale, false);
  await service.getPrices('L');
  assert.strictEqual(counts.UniqueWeapon, 1);
});

test('cacheStatus without cache', () => {
  const { service } = setup();
  assert.deepStrictEqual(service.cacheStatus('Nope'), { fresh: false, timestamp: null });
});

test('partial-failure payload expires after ERROR_TTL', async () => {
  const { ERROR_TTL } = require('../lib/service.js');
  assert.strictEqual(ERROR_TTL, 5 * 60 * 1000);
  let down = true;
  const { service, counts, advance } = setup({ fail: t => down && t === 'SkillGem' });
  await service.getPrices('L');
  advance(ERROR_TTL + 1);
  assert.strictEqual(service.cacheStatus('L').fresh, false);
  down = false;
  const p = await service.getPrices('L');
  assert.strictEqual(counts.UniqueWeapon, 2);
  assert.deepStrictEqual(p.errors, []);
});
