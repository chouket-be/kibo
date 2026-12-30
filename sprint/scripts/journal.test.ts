import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CoachError } from '../server/agents/types';

test('every request to an agent is timed, without the name of a course or a file', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-journal-'));
  process.env.SPRINT_HOME = dir;
  process.env.SPRINT_DATA = join(dir, 'data');
  process.env.SPRINT_DRIVE = join(dir, 'drive');
  process.env.SPRINT_AGY = join(dir, 'no-agy');
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const data = join(dir, 'data');
  const lib = createLibrary(data);
  lib.saveSettings({ exams: [{ id: 'c1', code: '', title: 'Droit secret', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  lib.addSource('c1', 'notes-secretes.txt', Buffer.from('un'), 'upload');
  const api = createApi(data, {
    run: async (ask) => {
      if ((ask.schema as { properties: Record<string, unknown> }).properties.chapters) return { chapters: [{ title: 'Chapitre secret', description: '', files: [0] }], examFiles: [] };
      throw new CoachError('signin', 'non');
    },
  });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close(), rmSync(dir, { recursive: true, force: true })));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();

  await call('/api/start', {});
  for (let i = 0; i < 300 && (await call('/api/prepare')).running; i++) await new Promise((r) => setTimeout(r, 5));
  const lines = readFileSync(join(data, 'log.jsonl'), 'utf8').split('\n').filter((l) => l.includes('"type":"request"'));
  const requests = lines.map((l) => JSON.parse(l));
  assert.deepEqual(requests.map((r) => [r.agent, r.kind, r.result]), [['gemini', 'plan', 'ok'], ['gemini', 'writing', 'signin']]);
  assert.ok(requests.every((r) => typeof r.ms === 'number'));
  assert.doesNotMatch(lines.join(), /secret/i);
  const { text } = await call('/api/diagnostic');
  assert.match(text, /"plan":\{"count":1,"failed":0,"medianSeconds":0/);
  assert.match(text, /"writing":\{"count":1,"failed":1/);
});
