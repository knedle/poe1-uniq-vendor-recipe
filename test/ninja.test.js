const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Calc = require('../lib/calc.js');
const { ITEM_CATEGORIES, fetchRawLeague, extractPrices } = require('../lib/ninja.js');

const recipesDoc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'recipes.json'), 'utf8'));
const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.json`), 'utf8'));

function fixtureRaw() {
  const items = {};
  for (const c of ITEM_CATEGORIES) items[c] = fixture(c).lines;
  return { items, currency: fixture('Exchange'), errors: [] };
}

function emptyRaw() {
  const items = {};
  for (const c of ITEM_CATEGORIES) items[c] = [];
  return { items, currency: { items: [], lines: [] }, errors: [] };
}

const doc = recipes => ({ pools: {}, recipes });
const uniqueRecipe = (name, extra = {}) => ({ id: 'x', result: { kind: 'unique', name, ...extra }, inputs: [{ kind: 'unique', name }] });

test('ITEM_CATEGORIES lists the verified overview types', () => {
  assert.deepStrictEqual(ITEM_CATEGORIES, ['UniqueWeapon', 'UniqueArmour', 'UniqueAccessory', 'UniqueFlask', 'UniqueJewel', 'UniqueMap', 'SkillGem']);
});

test('prices every recipe ref present in fixtures', () => {
  const data = extractPrices(fixtureRaw(), recipesDoc);
  const missingOnNinja = new Set(['u:Star of Wraeclast']);
  for (const r of recipesDoc.recipes) {
    for (const ref of [r.result, ...r.inputs]) {
      if (!['unique', 'gem', 'currency'].includes(ref.kind)) continue;
      const k = Calc.refKey(ref);
      if (missingOnNinja.has(k)) continue;
      assert.ok(data.prices[k] && data.prices[k].chaos > 0, `no price for ${k}`);
    }
  }
  assert.strictEqual(data.prices['u:Kingmaker'].category, 'UniqueWeapon');
  assert.ok(data.prices['u:Kingmaker'].detailsId);
});

test('unique ignores linked and foulborn', () => {
  const raw = emptyRaw();
  raw.items.UniqueWeapon = [
    { name: 'X', baseType: 'B', chaosValue: 500, listingCount: 5, links: 6, detailsId: 'x-6l' },
    { name: 'X', baseType: 'B', chaosValue: 1, listingCount: 5, variant: 'Foulborn', detailsId: 'foulborn-x' },
    { name: 'X', baseType: 'B', chaosValue: 40, listingCount: 50, detailsId: 'x' },
  ];
  const p = extractPrices(raw, doc([uniqueRecipe('X')])).prices['u:X'];
  assert.strictEqual(p.chaos, 40);
  assert.strictEqual(p.listings, 50);
  raw.items.UniqueWeapon = raw.items.UniqueWeapon.slice(0, 2);
  assert.strictEqual(extractPrices(raw, doc([uniqueRecipe('X')])).prices['u:X'], undefined);
});

test('unique counts variants', () => {
  const raw = emptyRaw();
  raw.items.UniqueArmour = [
    { name: 'X', baseType: 'B', chaosValue: 60, listingCount: 5, detailsId: 'x-a' },
    { name: 'X', baseType: 'B', chaosValue: 40, listingCount: 5, detailsId: 'x-b' },
  ];
  const p = extractPrices(raw, doc([uniqueRecipe('X')])).prices['u:X'];
  assert.strictEqual(p.chaos, 40);
  assert.strictEqual(p.variants, 2);
});

test('unique with baseType filter', () => {
  const data = extractPrices(fixtureRaw(), recipesDoc);
  assert.ok(data.prices['u:Combat Focus|Cobalt Jewel'].chaos > 0);
  assert.notStrictEqual(data.prices['u:Combat Focus|Cobalt Jewel'].detailsId, data.prices['u:Combat Focus|Crimson Jewel'].detailsId);
});

test('gem exact and approx', () => {
  const raw = emptyRaw();
  raw.items.SkillGem = [
    { name: 'G', gemLevel: 1, chaosValue: 1, listingCount: 10, detailsId: 'g-1' },
    { name: 'G', gemLevel: 20, gemQuality: 20, chaosValue: 30, listingCount: 10, detailsId: 'g-20-20' },
    { name: 'G', gemLevel: 20, chaosValue: 9, listingCount: 10, detailsId: 'g-20' },
    { name: 'G', gemLevel: 20, chaosValue: 2, corrupted: true, listingCount: 10, detailsId: 'g-20c' },
  ];
  const gem = (level, quality, corrupted) => ({ kind: 'gem', name: 'G', level, quality, corrupted });
  const d = doc([{ id: 'x', result: { kind: 'unique', name: 'R' }, inputs: [gem(1, 0, false), gem(10, 0, false), gem(20, 0, true)] }]);
  const p = extractPrices(raw, d).prices;
  assert.strictEqual(p['g:G|1|0|0'].chaos, 1);
  assert.ok(!p['g:G|1|0|0'].approx);
  assert.strictEqual(p['g:G|10|0|0'].chaos, 9);
  assert.strictEqual(p['g:G|10|0|0'].approx, true);
  assert.strictEqual(p['g:G|20|0|1'].chaos, 2);
});

test('pool unique-rings', () => {
  const data = extractPrices(fixtureRaw(), recipesDoc);
  const rings = data.pools['unique-rings'];
  assert.ok(rings.length > 50);
  for (let i = 1; i < rings.length; i++) assert.ok(rings[i - 1].chaos <= rings[i].chaos, 'sorted');
  assert.ok(rings.every(r => !r.name.startsWith('Foulborn ')));
  const gems = data.pools['prismatic-gems-20q'];
  assert.ok(gems.length > 0);
  assert.ok(gems.every(g => ['Elemental Hit', 'Wild Strike'].includes(g.name)));
});

test('divine rate', () => {
  const data = extractPrices(fixtureRaw(), recipesDoc);
  assert.ok(data.divine > 50);
  assert.strictEqual(data.prices['c:Chaos Orb'].chaos, 1);
  assert.ok(data.prices['c:Orb of Fusing'].listings > 0);
  assert.ok(data.prices['c:Orb of Fusing'].icon.startsWith('https://web.poecdn.com/'));
});

test('empty league', () => {
  const data = extractPrices(emptyRaw(), recipesDoc);
  assert.strictEqual(data.divine, null);
  assert.deepStrictEqual(data.prices, {});
  assert.deepStrictEqual(data.pools['unique-rings'], []);
});

test('fetchRawLeague partial failure', async () => {
  const calls = [];
  const fetchJson = async url => {
    calls.push(url);
    if (url.includes('type=SkillGem')) throw new Error('boom');
    if (url.includes('/exchange/')) return fixture('Exchange');
    return { lines: [{ name: 'A' }] };
  };
  const raw = await fetchRawLeague('Hardcore Covens', fetchJson);
  assert.strictEqual(raw.errors.length, 1);
  assert.match(raw.errors[0], /SkillGem/);
  assert.strictEqual(raw.items.UniqueWeapon.length, 1);
  assert.deepStrictEqual(raw.items.SkillGem, []);
  assert.ok(raw.currency.lines.length > 0);
  assert.ok(calls.every(u => u.includes('league=Hardcore%20Covens')));
});

test('fetchJsonHttps rejects when the connection drops mid-body', async () => {
  const http = require('http');
  const { fetchJsonHttps } = require('../lib/ninja.js');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write('{"lines":[');
    setTimeout(() => res.socket.destroy(), 20);
  });
  await new Promise(r => server.listen(0, r));
  try {
    const url = `http://127.0.0.1:${server.address().port}/x`;
    const outcome = await Promise.race([
      fetchJsonHttps(url).then(() => 'resolved', () => 'rejected'),
      new Promise(r => setTimeout(() => r('hung'), 1500)),
    ]);
    assert.strictEqual(outcome, 'rejected');
  } finally {
    server.close();
  }
});
