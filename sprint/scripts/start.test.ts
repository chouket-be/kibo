import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'sprint-start-'));
process.env.SPRINT_HOME = dir;
process.env.SPRINT_DATA = join(dir, 'data');
process.env.SPRINT_DRIVE = join(dir, 'drive');
process.env.SPRINT_AGY = join(dir, 'no-agy');
after(() => rmSync(dir, { recursive: true, force: true }));

// These modules capture the synthetic profile paths during module loading.
const { createApi } = await import('../server/api');
const { createLibrary } = await import('../server/library');

const exam = (id: string, title: string, date: string) => ({ id, code: '', title, date, time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] });
const chapter = { title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] };

test('one start plans every course and writes its chapters, and a course that fails does not stop the others', async (t) => {
  const data = join(dir, 'data');
  const lib = createLibrary(data);
  lib.saveSettings({ step: 'courses' as never, exams: [exam('c1', 'Cassé', '2027-01-08'), exam('c2', 'Droit', '2027-01-10')] });
  lib.addSource('c1', 'a.txt', Buffer.from('un'), 'upload');
  lib.addSource('c2', 'b.txt', Buffer.from('deux'), 'upload');
  const api = createApi(data, {
    run: async (ask) => {
      const schema = ask.schema as { properties: Record<string, unknown> };
      if (!schema.properties.chapters) return chapter;
      if (ask.prompt.includes('Cassé')) throw new Error('lecture impossible');
      return { chapters: [{ title: 'Un', description: '', files: [0] }], examFiles: [] };
    },
  });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();

  assert.equal((await call('/api/start', {})).running, true);
  let state;
  for (let i = 0; i < 200; i++) {
    state = await call('/api/prepare');
    if (!state.running) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.deepEqual([state.done, state.total, state.errors.map((e: { title: string }) => e.title)], [1, 1, ['Cassé']]);
  const app = await call('/api/app');
  // The setup screen reads this one: a course that could not be planned is said there too
  assert.deepEqual(app.prepare.errors.map((e: { title: string }) => e.title), ['Cassé']);
  assert.equal(app.settings.step, 'done');
  assert.deepEqual(app.courses.map((c: { title: string }) => c.title), ['Droit']);

  // A file added later is placed too: the student starts again from the same screen
  lib.addSource('c2', 'c.txt', Buffer.from('trois'), 'upload');
  await call('/api/start', {});
  for (let i = 0; i < 200; i++) {
    state = await call('/api/prepare');
    if (!state.running) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(state.total, 2);
});

test('the setup retry keeps two writing failures available until the student requests it', async (t) => {
  const data = join(dir, 'retry-writing');
  const lib = createLibrary(data);
  const target = exam('c1', 'Droit', '2027-01-08');
  lib.saveSettings({ step: 'courses', exams: [target] });
  const sources = ['one.txt', 'two.txt'].map((name) => lib.addSource('c1', name, Buffer.from(name), 'upload')!);
  lib.saveOutline(target.id, { chapters: sources.map((source, i) => ({ id: `ch0${i + 1}`, title: `Chapter ${i + 1}`, description: '', include: true, files: [source.id] })), examFiles: [] });
  let available = false;
  const api = createApi(data, { run: async () => {
    if (!available) throw new Error('writer unavailable');
    return chapter;
  } });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
  const idle = async () => {
    for (let i = 0; i < 100; i++) {
      const state = await call('/api/prepare');
      if (!state.running) return state;
    }
    assert.fail('chapter preparation did not finish');
  };
  await call('/api/start', {});
  assert.deepEqual((await idle()).errors.map((e: { chapterId: string }) => e.chapterId), ['ch01', 'ch02']);
  assert.deepEqual((await call('/api/watch')).news, []);
  assert.deepEqual((await call('/api/app')).courses, []);

  available = true;
  await call('/api/prepare', {}); // The retry already used by the setup screen.
  assert.deepEqual((await idle()).errors, []);
  assert.deepEqual((await call('/api/app')).courses[0].chapters.map((c: { id: string }) => c.id), ['ch01', 'ch02']);
});

test('a course without an exam date says TBA, not an hour without a day', () => {
  const { exam: sent } = createLibrary(join(dir, 'undated')).courseMeta(exam('c3', 'Sans date', ''));
  assert.deepEqual([sent.dateIso, sent.dateLabel, sent.timeLabel], ['TBA', 'TBA', 'TBA']);
});
