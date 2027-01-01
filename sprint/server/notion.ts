/**
 * The student's Notion, through Notion's own MCP server. The app registers itself there and the student approves in
 * their browser: no key to copy, no secret of ours. Only the tokens are kept, on this computer.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { type OAuthClientProvider, UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { OAuthClientInformationMixed, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import { readJson } from './json';

const SERVER = 'https://mcp.notion.com/mcp';
const WAIT = 10 * 60_000;

interface Saved { redirect?: string; client?: OAuthClientInformationMixed; tokens?: OAuthTokens; verifier?: string }

export function createNotion(file: string, o: { server?: string } = {}) {
  const address = new URL(o.server ?? SERVER);
  const read = () => readJson<Saved>(file, {});
  const write = (patch: Saved) => writeFileSync(file, JSON.stringify({ ...read(), ...patch }), { mode: 0o600 });
  let waiting: { server: Server; timer: NodeJS.Timeout } | null = null;

  const close = () => {
    if (!waiting) return;
    clearTimeout(waiting.timer);
    waiting.server.close();
    waiting.server.closeAllConnections();
    waiting = null;
  };

  const provider = (ask: (url: URL) => void, state: string): OAuthClientProvider => ({
    get redirectUrl() {
      return read().redirect;
    },
    get clientMetadata() {
      return { client_name: 'Tiwi', redirect_uris: [read().redirect!], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' };
    },
    state: () => state,
    clientInformation: () => read().client,
    saveClientInformation: (client) => write({ client }),
    tokens: () => read().tokens,
    saveTokens: (tokens) => write({ tokens }),
    saveCodeVerifier: (verifier) => write({ verifier }),
    codeVerifier: () => read().verifier!,
    redirectToAuthorization: ask,
    invalidateCredentials: (scope) => {
      if (scope === 'all' || scope === 'tokens') write({ tokens: undefined });
    },
  });

  const open = (auth: OAuthClientProvider) => new StreamableHTTPClientTransport(address, { authProvider: auth });
  const client = () => new Client({ name: 'tiwi', version: '1.0.0' });
  const again = () => new Error('Connecte Notion à nouveau.');

  async function one<T>(job: (c: Client) => Promise<T>): Promise<T> {
    if (!read().tokens) throw new Error('Connecte Notion d’abord.');
    const c = client();
    try {
      await c.connect(open(provider(() => { throw again(); }, '')));
      return await job(c);
    } catch (e) {
      throw e instanceof UnauthorizedError ? again() : e;
    } finally {
      await c.close();
    }
  }

  // One at a time: a refresh token used twice revokes the whole access
  let last: Promise<unknown> = Promise.resolve();
  const session = <T>(job: (c: Client) => Promise<T>): Promise<T> => {
    const next = last.then(() => one(job), () => one(job));
    last = next.catch(() => {});
    return next;
  };

  return {
    close,
    connected: () => !!read().tokens,
    disconnect() {
      close();
      if (existsSync(file)) rmSync(file);
    },
    /** Gives the page to open in the browser. The answer comes back to a server of this computer only. */
    async connect(): Promise<{ url: string }> {
      close();
      if (existsSync(file)) rmSync(file);
      const state = randomBytes(16).toString('base64url');
      let url = '';
      const auth = provider((u) => { url = u.href; }, state);
      let transport: StreamableHTTPClientTransport;
      const server = createServer((req, res) => {
        const back = new URL(req.url ?? '/', 'http://127.0.0.1');
        const reply = (status: number, text: string) =>
          res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }).end(`<!doctype html><meta charset="utf-8"><title>Tiwi</title><p>${text}</p>`);
        const code = back.searchParams.get('code');
        if (back.pathname !== '/callback' || back.searchParams.get('state') !== state || !code) return void reply(400, 'Demande refusée.');
        void transport.finishAuth(code).then(
          () => {
            reply(200, 'Notion est connecté. Tu peux revenir dans Tiwi.');
            close();
          },
          () => reply(400, 'La connexion n’a pas abouti. Recommence depuis Tiwi.'),
        );
      });
      await new Promise<void>((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
      const timer = setTimeout(close, WAIT);
      timer.unref();
      close();
      waiting = { server, timer };
      // A new port each time, so a new registration: the file was just removed
      write({ redirect: `http://127.0.0.1:${(server.address() as { port: number }).port}/callback` });
      transport = open(auth);
      const c = client();
      try {
        await c.connect(transport);
      } catch (e) {
        if (!(e instanceof UnauthorizedError)) throw (close(), e);
      } finally {
        await c.close();
      }
      if (!url) throw (close(), new Error('Notion n’a pas répondu.'));
      return { url };
    },
    /** What a tool of Notion answered, as text. */
    call: (name: string, args: Record<string, unknown>) =>
      session(async (c) => {
        const got = (await c.callTool({ name, arguments: args })) as { content?: { type: string; text?: string }[]; isError?: boolean };
        const text = (got.content ?? []).map((x) => x.text ?? '').join('\n');
        if (got.isError) throw new Error(text.slice(0, 300));
        return text;
      }),
    tools: () => session(async (c) => (await c.listTools()).tools),
  };
}
