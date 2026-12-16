const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const doc = JSON.parse(fs.readFileSync(path.join(root, 'recipes.json'), 'utf8'));
const snapshot = JSON.parse(fs.readFileSync(path.join(root, 'docs/source/poeqol-recipe-extra-2026-12-16.json'), 'utf8'));
const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.json`), 'utf8'));

const KINDS = new Set(['unique', 'currency', 'gem', 'cheapest', 'manual']);
const allRefs = () => doc.recipes.flatMap(r => [r.result, ...r.inputs]);

// Items the recipe data references that poe.ninja does not list (see docs/source/ninja-endpoints.md).
const KNOWN_MISSING_IN_FIXTURE = new Set(['Star of Wraeclast']);

test('all poeqol unique results present', () => {
  const results = new Set(doc.recipes.map(r => r.result.name));
  const expected = [...snapshot.uniques.map(u => u.result), 'Bitterdream', 'Replica Bitterdream'];
  for (const name of expected) assert.ok(results.has(name), `missing recipe for ${name}`);
});

test('combat focus has three variants', () => {
  const cf = doc.recipes.filter(r => r.result.name === 'Combat Focus');
  assert.strictEqual(cf.length, 3);
  assert.deepStrictEqual(cf.map(r => r.result.baseType).sort(), ['Cobalt Jewel', 'Crimson Jewel', 'Viridian Jewel']);
});

test('refs are valid', () => {
  const ids = new Set();
  const manualIds = new Set();
  for (const r of doc.recipes) {
    assert.ok(r.id && !ids.has(r.id), `bad or duplicate recipe id ${r.id}`);
    ids.add(r.id);
    assert.ok(Array.isArray(r.inputs) && r.inputs.length > 0, `${r.id} has no inputs`);
    for (const ref of [r.result, ...r.inputs]) {
      assert.ok(KINDS.has(ref.kind), `${r.id}: bad kind ${ref.kind}`);
      if ('qty' in ref) assert.ok(Number.isInteger(ref.qty) && ref.qty > 0, `${r.id}: bad qty`);
      switch (ref.kind) {
        case 'unique': case 'currency':
          assert.ok(typeof ref.name === 'string' && ref.name, `${r.id}: name required`); break;
        case 'gem':
          assert.ok(ref.name && Number.isInteger(ref.level) && Number.isInteger(ref.quality) && typeof ref.corrupted === 'boolean', `${r.id}: bad gem ${ref.name}`); break;
        case 'cheapest':
          assert.ok(ref.label && doc.pools[ref.pool], `${r.id}: bad pool ${ref.pool}`); break;
        case 'manual':
          assert.ok(ref.id && ref.label && typeof ref.default === 'number', `${r.id}: bad manual`);
          assert.ok(!manualIds.has(ref.id), `duplicate manual id ${ref.id}`);
          manualIds.add(ref.id); break;
      }
    }
    assert.notStrictEqual(r.result.kind, 'manual', `${r.id}: result must be priced from market`);
  }
});

test('loreweave needs 60 unique rings', () => {
  const r = doc.recipes.find(x => x.result.name === 'Loreweave');
  assert.deepStrictEqual(r.inputs.map(i => [i.kind, i.pool, i.qty]), [['cheapest', 'unique-rings', 60]]);
});

test('names exist in fixtures', () => {
  const uniqueNames = new Set(['UniqueWeapon', 'UniqueArmour', 'UniqueAccessory', 'UniqueFlask', 'UniqueJewel', 'UniqueMap']
    .flatMap(c => fixture(c).lines.map(l => l.name)));
  const gemNames = new Set(fixture('SkillGem').lines.map(l => l.name));
  const currencyNames = new Set(fixture('Exchange').items.map(i => i.name));
  for (const ref of allRefs()) {
    if (KNOWN_MISSING_IN_FIXTURE.has(ref.name)) continue;
    if (ref.kind === 'unique') assert.ok(uniqueNames.has(ref.name), `unique not on poe.ninja: ${ref.name}`);
    if (ref.kind === 'gem') assert.ok(gemNames.has(ref.name), `gem not on poe.ninja: ${ref.name}`);
    if (ref.kind === 'currency') assert.ok(currencyNames.has(ref.name), `currency not on poe.ninja: ${ref.name}`);
  }
  for (const [id, pool] of Object.entries(doc.pools)) {
    for (const n of pool.names || []) assert.ok(gemNames.has(n) || uniqueNames.has(n), `pool ${id}: ${n} not on poe.ninja`);
  }
});
