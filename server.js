const http = require('http');
const fs = require('fs');
const path = require('path');
const { fetchJsonHttps } = require('./lib/ninja.js');
const { createPriceService } = require('./lib/service.js');

const LEAGUES_URL = 'https://www.pathofexile.com/api/trade/data/leagues';

// Only these files are served; everything else (server code, cache, docs, tests) stays private.
const PUBLIC_FILES = {
  'index.html': 'text/html; charset=utf-8',
  'recipes.json': 'application/json; charset=utf-8',
  'lib/calc.js': 'text/javascript; charset=utf-8',
  'CurrencyRerollRare.png': 'image/png',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function createServer({ service, fetchJson, rootDir }) {
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const league = u.searchParams.get('league');

    if (u.pathname === '/api/leagues') {
      fetchJson(LEAGUES_URL)
        .then(d => sendJson(res, 200, d))
        .catch(e => sendJson(res, 502, { error: e.message }));
      return;
    }

    if (u.pathname === '/api/cache-status') {
      if (!league) return sendJson(res, 400, { error: 'missing league' });
      return sendJson(res, 200, service.cacheStatus(league));
    }

    if (u.pathname === '/api/prices') {
      if (!league) return sendJson(res, 400, { error: 'missing league' });
      service.getPrices(league)
        .then(p => sendJson(res, 200, p))
        .catch(e => sendJson(res, e.status || 500, { error: e.message }));
      return;
    }

    let rel;
    try {
      rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
    } catch (e) {
      res.writeHead(400); res.end('Bad request'); return;
    }
    if (rel.split(/[\\/]/).some(seg => seg.startsWith('.'))) { res.writeHead(403); res.end('Forbidden'); return; }
    const type = PUBLIC_FILES[rel];
    if (!type) { res.writeHead(404); res.end('Not found'); return; }
    fs.readFile(path.join(rootDir, rel), (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': type });
      res.end(data);
    });
  });
}

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  const recipesDoc = JSON.parse(fs.readFileSync(path.join(__dirname, 'recipes.json'), 'utf8'));
  const service = createPriceService({ cacheDir: path.join(__dirname, 'cache'), fetchJson: fetchJsonHttps, recipesDoc });
  createServer({ service, fetchJson: fetchJsonHttps, rootDir: __dirname })
    .listen(PORT, () => console.log(`poe1-uniq running on http://localhost:${PORT}`));
}

module.exports = { createServer };
