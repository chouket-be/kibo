/** The window keeps its own address: what it asks the engine goes through its server. */
const http = require('node:http');

/** Never for the window: quitting, and the progress, which Kibo must not write. */
const CLOSED = ['/api/sync', '/api/quit'];
const PROGRESS = '/api/engine/progress';

const say = (res, status, error) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error }));

/** `engine`: `{ state: 'ready' | 'starting' | 'absent', origin }`. */
function relayToEngine(req, res, engine, appOrigin) {
  const { origin } = req.headers;
  if (origin && origin !== appOrigin) return say(res, 403, 'Accès refusé');
  const url = new URL(req.url, appOrigin);
  let path = `${url.pathname}${url.search}`;
  if (url.pathname === PROGRESS && req.method === 'GET') path = '/api/sync';
  else if (CLOSED.includes(url.pathname) || url.pathname.startsWith('/api/engine/')) return say(res, 404, 'Introuvable');
  if (engine.state !== 'ready') return say(res, engine.state === 'starting' ? 503 : 404, 'Moteur absent');

  const target = new URL(engine.origin);
  const headers = { ...req.headers, host: target.host, ...(origin && { origin: target.origin }) };
  const out = http.request({ host: target.hostname, port: target.port, method: req.method, path, headers }, (answer) => {
    res.writeHead(answer.statusCode, answer.headers);
    answer.pipe(res);
  });
  out.on('error', () => (res.headersSent ? res.destroy() : say(res, 502, 'Le moteur ne répond pas')));
  // Piped, never held: a lecture video does not fit in memory
  req.pipe(out);
}

module.exports = { relayToEngine };
