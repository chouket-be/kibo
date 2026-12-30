import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { CoachError, type Reset, type Runner } from '../server/agents/types';

const dir = mkdtempSync(join(tmpdir(), 'sprint-pause-'));
process.env.SPRINT_HOME = dir;
process.env.SPRINT_DATA = join(dir, 'data');
process.env.SPRINT_DRIVE = join(dir, 'drive');
process.env.SPRINT_AGY = join(dir, 'no-agy');
after(() => rmSync(dir, { recursive: true, force: true }));

const exam = { id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] };
const chapter = { title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] };
const until = async (ready: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 300 && !(await ready()); i++) await new Promise((r) => setTimeout(r, 5));
};
const limit = () => new CoachError('limit', 'La limite de ton compte Gemini est atteinte.');

async function preparing(name: string, reset: () => Promise<Reset>) {
  const { createLibrary } = await import('../server/library');
  const { createPreparer } = await import('../server/prepare');
  const lib = createLibrary(join(dir, name));
  lib.saveSettings({ exams: [exam] });
  const file = lib.addSource('c1', 'a.txt', Buffer.from('un'), 'upload')!;
  lib.saveOutline('c1', { chapters: [{ id: 'ch01', title: 'Un', description: '', files: [file.id], include: true }], examFiles: [] });
  let calls = 0;
  const run: Runner = async () => {
    if (!calls++) throw limit();
    return chapter;
  };
  const p = createPreparer(lib, run, join(dir, name), () => {}, reset, undefined, 5);
  p.start();
  return { p, lib };
}

test('a pause ends when the student asks for a new try', async () => {
  const at = Date.now() + 3_600_000;
  const { p, lib } = await preparing('button', async () => ({ at, known: false }));
  await until(() => !!p.state().pausedUntil);
  assert.deepEqual([p.state().pausedUntil, p.state().pauseKnown], [new Date(at).toISOString(), false]);
  p.wake();
  await until(() => !p.state().running);
  assert.deepEqual([p.state().pausedUntil, lib.hasChapter('c1', 'ch01')], [null, true]);
});

test('a pause ends by itself once the clock has passed the time, however long the computer slept', async () => {
  const { p, lib } = await preparing('clock', async () => ({ at: Date.now() - 59_950, known: true }));
  await until(() => !p.state().running);
  assert.ok(lib.hasChapter('c1', 'ch01'));
});

test('a limit reached while the course is being planned is waited for, not reported', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const data = join(dir, 'data');
  const lib = createLibrary(data);
  lib.saveSettings({ exams: [exam] });
  lib.addSource('c1', 'a.txt', Buffer.from('un'), 'upload');
  let calls = 0;
  const api = createApi(data, {
    run: async (ask) => {
      if (!calls++) throw limit();
      return (ask.schema as { properties: Record<string, unknown> }).properties.chapters ? { chapters: [{ title: 'Un', description: '', files: [0] }], examFiles: [] } : chapter;
    },
  });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();

  await call('/api/start', {});
  await until(async () => !!(await call('/api/prepare')).pausedUntil);
  const paused = await call('/api/prepare');
  assert.deepEqual([paused.running, paused.errors], [true, []]);
  // Another agent does not have to wait for the first one's time
  await call('/api/settings', { agent: 'claude' });
  await until(async () => !(await call('/api/prepare')).running);
  const done = await call('/api/prepare');
  assert.deepEqual([done.done, done.total, done.errors], [1, 1, []]);
});
