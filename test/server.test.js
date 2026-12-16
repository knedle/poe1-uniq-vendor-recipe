const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { createServer } = require('../server.js');

async function withServer(service, fn, fetchJson = async () => ({ result: [{ id: 'Covens' }] })) {
  const server = createServer({ service, fetchJson, rootDir: path.join(__dirname, '..') });
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { await new Promise(r => server.close(r)); }
}

const okService = {
  getPrices: async league => ({ league, timestamp: 1, data: { divine: 200, prices: {}, pools: {} }, errors: [], stale: false }),
  cacheStatus: () => ({ fresh: true, timestamp: 1 }),
};

test('/api/prices returns payload', async () => {
  await withServer(okService, async base => {
    const r = await fetch(`${base}/api/prices?league=Covens`);
    assert.strictEqual(r.status, 200);
    const j = await r.json();
    assert.strictEqual(j.league, 'Covens');
    assert.ok(j.data);
  });
});

test('/api/prices without league is 400', async () => {
  await withServer(okService, async base => {
    assert.strictEqual((await fetch(`${base}/api/prices`)).status, 400);
    assert.strictEqual((await fetch(`${base}/api/cache-status`)).status, 400);
  });
});

test('/api/prices upstream failure is 502', async () => {
  const failing = { ...okService, getPrices: async () => { const e = new Error('down'); e.status = 502; throw e; } };
  await withServer(failing, async base => {
    const r = await fetch(`${base}/api/prices?league=X`);
    assert.strictEqual(r.status, 502);
    assert.strictEqual((await r.json()).error, 'down');
  });
});

test('/api/cache-status and /api/leagues', async () => {
  await withServer(okService, async base => {
    assert.deepStrictEqual(await (await fetch(`${base}/api/cache-status?league=X`)).json(), { fresh: true, timestamp: 1 });
    const l = await fetch(`${base}/api/leagues`);
    assert.strictEqual(l.status, 200);
    assert.strictEqual((await l.json()).result[0].id, 'Covens');
  });
});

test('/api/leagues upstream failure is 502', async () => {
  await withServer(okService, async base => {
    assert.strictEqual((await fetch(`${base}/api/leagues`)).status, 502);
  }, async () => { throw new Error('down'); });
});

test('static files', async () => {
  await withServer(okService, async base => {
    const js = await fetch(`${base}/lib/calc.js`);
    assert.strictEqual(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
    assert.strictEqual((await fetch(`${base}/recipes.json`)).status, 200);
  });
});

test('forbidden and private paths', async () => {
  await withServer(okService, async base => {
    assert.strictEqual((await fetch(`${base}/.git/config`)).status, 403);
    assert.strictEqual((await fetch(`${base}/..%2fserver.js`)).status, 403);
    assert.strictEqual((await fetch(`${base}/server.js`)).status, 404);
    assert.strictEqual((await fetch(`${base}/cache/Covens.json`)).status, 404);
  });
});
