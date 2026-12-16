const test = require('node:test');
const assert = require('node:assert');
const Calc = require('../lib/calc.js');

test('tierFor thresholds', () => {
  assert.strictEqual(Calc.GREEN, 20);
  assert.strictEqual(Calc.ORANGE, 5);
  const cases = [[25, 1, 'green'], [20, 1, 'green'], [19, 1, 'orange'], [5, 1, 'orange'], [4, 1, 'red'],
    [null, 1, 'red'], [30, 60, 'red'], [100, 60, 'green']];
  for (const [l, q, t] of cases) assert.strictEqual(Calc.tierFor(l, q), t, `tierFor(${l},${q})`);
});

test('refKey formats', () => {
  assert.strictEqual(Calc.refKey({ kind: 'unique', name: 'X' }), 'u:X');
  assert.strictEqual(Calc.refKey({ kind: 'unique', name: 'X', baseType: 'B' }), 'u:X|B');
  assert.strictEqual(Calc.refKey({ kind: 'currency', name: 'Orb of Fusing' }), 'c:Orb of Fusing');
  assert.strictEqual(Calc.refKey({ kind: 'gem', name: 'G', level: 20, quality: 0, corrupted: true }), 'g:G|20|0|1');
  assert.strictEqual(Calc.refKey({ kind: 'cheapest', pool: 'p' }), 'p:p');
  assert.strictEqual(Calc.refKey({ kind: 'manual', id: 'm' }), 'm:m');
});

const U = { kind: 'unique', name: 'X' };

test('priceRef unique', () => {
  const data = { divine: 200, prices: { 'u:X': { chaos: 100, listings: 30 } }, pools: {} };
  const p = Calc.priceRef(U, data, {});
  assert.strictEqual(p.unit, 100);
  assert.strictEqual(p.total, 100);
  assert.strictEqual(p.tier, 'green');
  assert.deepStrictEqual(p.flags, []);
  const v = Calc.priceRef(U, { ...data, prices: { 'u:X': { chaos: 100, listings: 30, variants: 3, approx: true } } }, {});
  assert.ok(v.flags.includes('variants'));
  assert.ok(v.flags.includes('approx'));
});

test('priceRef missing price', () => {
  const p = Calc.priceRef(U, { divine: 200, prices: {}, pools: {} }, {});
  assert.strictEqual(p.unit, null);
  assert.strictEqual(p.total, null);
  assert.strictEqual(p.tier, 'red');
  assert.deepStrictEqual(p.flags, ['missing']);
});

test('priceRef qty multiplies and checks listings', () => {
  const data = { prices: { 'u:X': { chaos: 2, listings: 3 } }, pools: {} };
  const p = Calc.priceRef({ ...U, qty: 4 }, data, {});
  assert.strictEqual(p.total, 8);
  assert.strictEqual(p.tier, 'red');
});

test('priceRef cheapest fills qty greedily', () => {
  const data = { prices: {}, pools: { p: [{ name: 'a', chaos: 1, listings: 2 }, { name: 'b', chaos: 2, listings: 3 }, { name: 'c', chaos: 5, listings: 100 }] } };
  const p = Calc.priceRef({ kind: 'cheapest', label: 'L', pool: 'p', qty: 4 }, data, {});
  assert.strictEqual(p.total, 6);
  assert.strictEqual(p.unit, 1.5);
  assert.strictEqual(p.listings, 105);
  assert.strictEqual(p.tier, 'green');
  const s = Calc.priceRef({ kind: 'cheapest', label: 'L', pool: 'p', qty: 200 }, data, {});
  assert.strictEqual(s.total, null);
  assert.strictEqual(s.tier, 'red');
  assert.deepStrictEqual(s.flags, ['short']);
});

test('priceRef manual', () => {
  const ref = { kind: 'manual', id: 'm', label: 'M', default: 3 };
  const data = { prices: {}, pools: {} };
  const d = Calc.priceRef(ref, data, {});
  assert.strictEqual(d.unit, 3);
  assert.strictEqual(d.manual, true);
  assert.strictEqual(Calc.priceRef(ref, data, { m: '7' }).unit, 7);
  assert.strictEqual(Calc.priceRef(ref, data, { m: '0' }).unit, 0);
  for (const bad of ['', '-3', 'abc', null, NaN, undefined]) {
    assert.strictEqual(Calc.priceRef(ref, data, { m: bad }).unit, 3, `override ${bad}`);
  }
});

const recipe = {
  id: 'r',
  result: { kind: 'unique', name: 'R' },
  inputs: [{ kind: 'unique', name: 'A' }, { kind: 'unique', name: 'B' }, { kind: 'currency', name: 'Orb of Fusing' }],
};
const fullData = {
  divine: 200,
  prices: {
    'u:R': { chaos: 300, listings: 30 }, 'u:A': { chaos: 100, listings: 30 },
    'u:B': { chaos: 50, listings: 8 }, 'c:Orb of Fusing': { chaos: 0.5, listings: 500 },
  },
  pools: {},
};

test('evaluateRecipe', () => {
  const e = Calc.evaluateRecipe(recipe, fullData, {});
  assert.strictEqual(e.cost, 150.5);
  assert.strictEqual(e.profit, 149.5);
  assert.strictEqual(e.profitDiv, 149.5 / 200);
  assert.strictEqual(e.tier, 'orange');
  assert.strictEqual(e.complete, true);
  assert.strictEqual(e.hasManual, false);
  assert.strictEqual(e.inputs.length, 3);
});

test('evaluateRecipe incomplete', () => {
  const prices = { ...fullData.prices };
  delete prices['u:B'];
  const e = Calc.evaluateRecipe(recipe, { ...fullData, prices }, {});
  assert.strictEqual(e.complete, false);
  assert.strictEqual(e.profit, null);
  assert.strictEqual(e.cost, null);
  assert.strictEqual(e.tier, 'red');
});

test('evaluateRecipe manual', () => {
  const r = { ...recipe, inputs: [{ kind: 'unique', name: 'A' }, { kind: 'manual', id: 'm', label: 'M', default: 2 }] };
  const e = Calc.evaluateRecipe(r, fullData, {});
  assert.strictEqual(e.hasManual, true);
  assert.strictEqual(e.tier, 'green');
  assert.strictEqual(e.cost, 102);
});

test('evaluateRecipe empty league', () => {
  const e = Calc.evaluateRecipe(recipe, { divine: null, prices: {}, pools: {} }, {});
  assert.strictEqual(e.complete, false);
  assert.strictEqual(e.profit, null);
  assert.strictEqual(e.profitDiv, null);
});

test('withinBudget', () => {
  assert.strictEqual(Calc.withinBudget({ cost: 150 }, null), true);
  assert.strictEqual(Calc.withinBudget({ cost: 150 }, 150), true);
  assert.strictEqual(Calc.withinBudget({ cost: 150.5 }, 150), false);
  assert.strictEqual(Calc.withinBudget({ cost: null }, 1000), false);
  assert.strictEqual(Calc.withinBudget({ cost: null }, null), true);
});

test('divLabel shows divines only from one divine up', () => {
  assert.strictEqual(Calc.divLabel(3674, 245), '15.0 div');
  assert.strictEqual(Calc.divLabel(245, 245), '1.0 div');
  assert.strictEqual(Calc.divLabel(244.9, 245), null);
  assert.strictEqual(Calc.divLabel(null, 245), null);
  assert.strictEqual(Calc.divLabel(5000, null), null);
  assert.strictEqual(Calc.divLabel(-500, 250), null);
});
