const assert = require('node:assert/strict');
const http = require('node:http');
const { after, test } = require('node:test');
const { relayToEngine } = require('../engine-proxy.cjs');

const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
const origin = (server) => `http://127.0.0.1:${server.address().port}`;
const servers = [];
after(() => servers.forEach((s) => s.close()));

/** An engine that says what it received, and a window server that relays to it. */
async function pair(state = 'ready') {
  const engine = await listen((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ method: req.method, url: req.url, host: req.headers.host, origin: req.headers.origin ?? null, body }));
    });
  });
  const app = await listen((req, res) => {
    relayToEngine(req, res, { state, origin: origin(engine) }, origin(app));
  });
  servers.push(engine, app);
  return { engine, app };
}

test('a call of the app reaches the engine, with its body and the engine as host', async () => {
  const { engine, app } = await pair();
  const res = await fetch(`${origin(app)}/api/settings?x=1`, { method: 'POST', body: '{"a":1}', headers: { origin: origin(app) } });
  assert.deepEqual(await res.json(), { method: 'POST', url: '/api/settings?x=1', host: new URL(origin(engine)).host, origin: origin(engine), body: '{"a":1}' });
});

test('the progress of the engine can be read, never written through Kibo', async () => {
  const { app } = await pair();
  assert.equal((await (await fetch(`${origin(app)}/api/engine/progress`)).json()).url, '/api/sync');
  assert.equal((await fetch(`${origin(app)}/api/engine/progress`, { method: 'PUT', body: '{}' })).status, 404);
  assert.equal((await fetch(`${origin(app)}/api/sync`)).status, 404);
  assert.equal((await fetch(`${origin(app)}/api/quit`, { method: 'POST' })).status, 404);
});

test('a request sent by another page is refused', async () => {
  const { app } = await pair();
  assert.equal((await fetch(`${origin(app)}/api/settings`, { method: 'POST', headers: { origin: 'http://localhost:3000' } })).status, 403);
});

test('an engine that is starting or absent is said', async () => {
  const starting = await pair('starting');
  assert.equal((await fetch(`${origin(starting.app)}/api/app`)).status, 503);
  const absent = await pair('absent');
  assert.equal((await fetch(`${origin(absent.app)}/api/app`)).status, 404);
});
