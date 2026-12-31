import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createNotion } from '../server/notion';

const dir = mkdtempSync(join(tmpdir(), 'sprint-notion-'));
let challenge = '', redirect = '', valid = 'first', refresh = 'again', replayed = false;

/** Notion as its documents describe it: registration, PKCE, then tools behind a token. */
const server = createServer(async (req, res) => {
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  let raw = '';
  for await (const c of req) raw += c;
  const json = (status: number, value: unknown, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(value));
  const url = new URL(req.url!, base);
  if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) return json(200, { resource: `${base}/mcp`, authorization_servers: [base] });
  if (url.pathname.startsWith('/.well-known/oauth-authorization-server'))
    return json(200, { issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`, response_types_supported: ['code'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] });
  if (url.pathname === '/register') {
    const asked = JSON.parse(raw);
    redirect = asked.redirect_uris[0];
    return json(201, { ...asked, client_id: 'kibo-1' });
  }
  if (url.pathname === '/token') {
    const sent = new URLSearchParams(raw);
    if (sent.get('client_secret')) return json(400, { error: 'invalid_request' });
    if (sent.get('grant_type') === 'refresh_token') {
      // Notion revokes the whole access when a refresh token is used twice
      if (sent.get('refresh_token') !== refresh) return (replayed = true), json(400, { error: 'invalid_grant' });
      refresh = `${refresh}+`;
      return json(200, { access_token: valid, token_type: 'Bearer', refresh_token: refresh, expires_in: 3600 });
    }
    if (createHash('sha256').update(sent.get('code_verifier') ?? '').digest('base64url') !== challenge) return json(400, { error: 'invalid_grant' });
    return json(200, { access_token: valid, token_type: 'Bearer', refresh_token: 'again', expires_in: 3600 });
  }
  if (req.headers.authorization !== `Bearer ${valid}`) return json(401, { error: 'invalid_token' }, { 'www-authenticate': 'Bearer' });
  if (req.method !== 'POST') return json(405, {});
  const m = JSON.parse(raw);
  if (m.id === undefined) return res.writeHead(202).end();
  const result = m.method === 'initialize'
    ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } }
    : { content: [{ type: 'text', text: `${m.params.name}:${JSON.stringify(m.params.arguments)}` }] };
  return json(200, { jsonrpc: '2.0', id: m.id, result });
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const address = `http://127.0.0.1:${(server.address() as { port: number }).port}/mcp`;
const file = join(dir, 'notion.json');
const notion = createNotion(file, { server: address });
after(() => {
  notion.close();
  server.close();
  server.closeAllConnections();
  rmSync(dir, { recursive: true, force: true });
});

/** What the browser does once the student has approved. */
async function approve(url: string, state?: string) {
  const asked = new URL(url);
  challenge = asked.searchParams.get('code_challenge')!;
  return fetch(`${asked.searchParams.get('redirect_uri')}?code=abc&state=${state ?? asked.searchParams.get('state')}`);
}

test('the student approves in the browser, and the tools answer', async () => {
  assert.equal(notion.connected(), false);
  await assert.rejects(notion.call('notion-fetch', { id: 'x' }), /Connecte Notion/);

  const { url } = await notion.connect();
  assert.match(redirect, /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
  assert.equal(new URL(url).searchParams.get('code_challenge_method'), 'S256');

  assert.equal((await approve(url, 'forged')).status, 400);
  assert.equal(notion.connected(), false);

  const res = await approve(url);
  assert.equal(res.status, 200);
  assert.equal(notion.connected(), true);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(await notion.call('notion-fetch', { id: 'x' }), 'notion-fetch:{"id":"x"}');
  await assert.rejects(fetch(redirect), 'the callback server is closed');
});

test('two requests at once renew the access one at a time', async () => {
  valid = 'second';
  await Promise.all([notion.call('notion-fetch', { id: 'a' }), notion.call('notion-fetch', { id: 'b' })]);
  assert.equal(replayed, false);
});

test('an access Notion no longer accepts asks to connect again', async () => {
  valid = 'revoked';
  refresh = 'gone';
  await assert.rejects(notion.call('notion-fetch', { id: 'x' }), /Connecte Notion/);
  assert.equal(notion.connected(), false);
});

test('disconnecting forgets the tokens', () => {
  notion.disconnect();
  assert.equal(notion.connected(), false);
  assert.equal(existsSync(file), false);
});
