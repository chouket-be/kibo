import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'sprint-api-'));
process.env.SPRINT_HOME = dir;
process.env.SPRINT_DATA = join(dir, 'data');
process.env.SPRINT_DRIVE = join(dir, 'drive');
process.env.SPRINT_AGY = join(dir, 'no-agy');
after(() => rmSync(dir, { recursive: true, force: true }));

test('the window can ask to check the Drive, read the news and dismiss them', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const drive = join(dir, 'drive');
  mkdirSync(join(drive, 'Cours'), { recursive: true });
  createLibrary(join(dir, 'data')).saveSettings({ step: 'done', drive, exams: [{ id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: ['Cours'] }] });
  const api = createApi(join(dir, 'data'), {
    settleMs: 10,
    run: async (ask) => {
      const schema = ask.schema as { properties: Record<string, unknown> };
      if (schema.properties.chapters) return { chapters: [{ title: 'Un', description: '', files: [0] }], examFiles: [] };
      return { title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] };
    },
  });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  // Closed even when an assertion fails, or the run never ends
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();

  writeFileSync(join(drive, 'Cours/a.txt'), 'un');
  await call('/api/watch/check', {});
  let state;
  for (let i = 0; i < 100; i++) {
    state = await call('/api/watch');
    if (state.news.length && state.news[0].where) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.deepEqual(state.news.map((n: { name: string; where: string }) => [n.name, n.where]), [['a.txt', 'Un']]);
  await call('/api/watch/seen', {});
  assert.deepEqual((await call('/api/watch')).news, []);
});

test('a calendar arrives by link or by file, and its link stays on this computer', async (t) => {
  const { createApi } = await import('../server/api');
  const data = join(dir, 'calendar-data');
  const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '');
  const ics = `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:1\nSUMMARY:EXAM: Droit\nDTSTART:${soon(10)}T080000Z\nDTEND:${soon(10)}T100000Z\nEND:VEVENT\nEND:VCALENDAR\n`;
  const api = createApi(data, { run: async () => ({}), fetch: async () => new Response(ics) });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object | string) => (await fetch(url + path, body ? { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) } : {})).json();

  const linked = await call('/api/calendar/link', { link: 'webcal://horaire.example/s3cret', titles: [] });
  assert.deepEqual([linked.page, linked.calendar.following, linked.calendar.exams[0].title], [false, true, 'Droit']);
  assert.ok(!JSON.stringify([linked, await call('/api/calendar'), await call('/api/diagnostic'), await call('/api/app')]).includes('s3cret'));

  await call('/api/calendar/forget', {});
  assert.equal((await call('/api/calendar')).following, false);

  const dropped = await call('/api/discover/timetable?name=horaire.ics', ics);
  assert.equal(dropped.calendar.exams[0].title, 'Droit');
});

test('a calendar of lessons is taken when no assistant can be asked about exams', async (t) => {
  const { createApi } = await import('../server/api');
  const { CoachError } = await import('../server/agents/types');
  const ics = 'BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:1\nSUMMARY:Droit\nDTSTART:20990110T080000Z\nDTEND:20990110T100000Z\nEND:VEVENT\nEND:VCALENDAR\n';
  let asked = 0;
  const api = createApi(join(dir, 'no-assistant'), { run: async () => { asked++; throw new CoachError('signin', 'x'); } });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/discover/timetable?name=h.ics&title=Droit`, { method: 'POST', body: ics });
  assert.equal(res.status, 200);
  assert.deepEqual([asked, (await res.json() as { exams: unknown[] }).exams], [1, []]);
});

test('a limit or a timeout while reading the exams of a calendar is said, not shown as none found', async (t) => {
  const { createApi } = await import('../server/api');
  const { CoachError } = await import('../server/agents/types');
  const ics = 'BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:1\nSUMMARY:Droit\nDTSTART:20990110T080000Z\nDTEND:20990110T100000Z\nEND:VEVENT\nEND:VCALENDAR\n';
  for (const code of ['limit', 'timeout'] as const) {
    const api = createApi(join(dir, `exams-${code}`), { run: async () => { throw new CoachError(code, 'x'); } });
    const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
    await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
    t.after(() => (server.closeAllConnections(), server.close()));
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/discover/timetable?name=h.ics&title=Droit`, { method: 'POST', body: ics });
    assert.deepEqual([res.ok, (await res.json() as { code?: string }).code], [false, code]);
  }
});

test('an assistant that was never installed is said to be signed out, not broken', async (t) => {
  const { createApi } = await import('../server/api');
  const api = createApi(join(dir, 'never-installed'));
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/discover/timetable?name=h.txt&title=Droit`, { method: 'POST', body: 'Examen de droit le 10 janvier' });
  assert.equal((await res.json() as { code?: string }).code, 'signin');
});

test('a course takes a folder of the computer, chosen from the home directory, without a Drive', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const data = join(dir, 'data');
  mkdirSync(join(dir, 'Cours locaux'), { recursive: true });
  mkdirSync(join(dir, '.cache'), { recursive: true });
  writeFileSync(join(dir, 'Cours locaux/a.txt'), 'local');
  const exam = { id: 'c2', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] };
  createLibrary(data).saveSettings({ step: 'sources', drive: null, exams: [exam as never] });
  const api = createApi(data, { run: async () => ({ chapters: [{ title: 'Un', description: '', files: [0] }], examFiles: [] }) });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();

  const top = await call('/api/folders?path=');
  assert.ok(top.folders.includes('Cours locaux'));
  assert.ok(!top.folders.includes('.cache') && !top.folders.includes('data'), 'neither hidden folders nor Tiwi’s own');
  const inside = await call(`/api/folders?path=${encodeURIComponent('Cours locaux')}`);
  assert.equal(inside.folder, join(dir, 'Cours locaux'));

  assert.match((await call('/api/settings', { exams: [{ ...exam, folders: [dir] }] })).error, /dossier/);
  await call('/api/settings', { exams: [{ ...exam, folders: [inside.folder] }] });
  const outline = await call('/api/outline', { courseId: 'c2' });
  assert.equal(outline.chapters.length, 1);
  assert.deepEqual((await call('/api/sources?course=c2')).files.map((f: { name: string }) => f.name), ['a.txt']);
});

test('the window’s backup reaches the Drive, one file per computer, with no exam to sync', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const drive = join(dir, 'shared-drive');
  mkdirSync(drive, { recursive: true });
  const computer = async (name: string) => {
    const data = join(dir, name);
    createLibrary(data).saveSettings({ drive });
    const api = createApi(data, { run: async () => 'ok' });
    const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
    await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
    t.after(() => (server.closeAllConnections(), server.close()));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return (path: string, body: string) => fetch(url + path, { method: 'POST', body });
  };
  const copies = () => {
    const folder = join(drive, 'Tiwi', 'Copies');
    return readdirSync(folder).map((f) => readFileSync(join(folder, f), 'utf8')).sort();
  };

  // Over the 4 MB the other requests are limited to
  const first = await computer('computer-a');
  const big = JSON.stringify({ version: 1, note: 'é'.repeat(3 * 1024 * 1024) }, null, 2);
  assert.equal((await first('/api/backup', big)).status, 200);
  await first('/api/drive/export', '{}');
  assert.deepEqual(copies(), [big]);

  for (const bad of ['{"version":', '{"courses":[]}', 'null']) assert.equal((await first('/api/backup', bad)).ok, false);
  await first('/api/drive/export', '{}');
  assert.deepEqual(copies(), [big]);

  const second = await computer('computer-b');
  await second('/api/backup', '{"version":1}');
  await second('/api/drive/export', '{}');
  assert.deepEqual(copies(), [big, '{"version":1}'].sort());
});

test('the copy the window sent can be read back by a window that lost its storage', async (t) => {
  const { createApi } = await import('../server/api');
  const api = createApi(join(dir, 'read-back'), { run: async () => 'ok' });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/backup`;

  assert.deepEqual(await (await fetch(url)).json(), { copy: null });
  const sent = '{\n  "version": 1, "note": "é"\n}';
  await fetch(url, { method: 'POST', body: sent });
  assert.deepEqual(await (await fetch(url)).json(), { copy: sent });
});

test('an emptied or new window does not overwrite the copy that holds the courses', async () => {
  const { copyWindow, keepWindow } = await import('../server/backup');
  const course = (id: string, ...typed: string[]) => ({ id, chapters: typed.map((ch) => ({ id: ch, handWritten: true })) });
  const full = JSON.stringify({ version: 1, catalog: { courses: [course('droit', 'ch01'), course('algo')] } });
  const more = JSON.stringify({ version: 1, catalog: { courses: [course('droit', 'ch01', 'ch02'), course('algo'), course('chimie')] } });
  const after = (name: string, next: string) => {
    const data = join(dir, name), drive = join(dir, `${name}-drive`);
    mkdirSync(data, { recursive: true });
    const folder = join(drive, 'Tiwi', 'Copies');
    for (const text of [full, next]) {
      keepWindow(data, Buffer.from(text));
      assert.equal(copyWindow(data, drive), true);
    }
    // The file of this computer comes first: a dated one is longer
    return readdirSync(folder).sort((x, y) => x.length - y.length).map((f) => readFileSync(join(folder, f), 'utf8'));
  };

  assert.deepEqual(after('grown', more), [more]);
  // An unreadable workspace file, a window with new storage, a typed chapter gone
  for (const [name, next] of [
    ['emptied', JSON.stringify({ version: 1, catalog: { courses: [] } })],
    ['moved', '{"version":1}'],
    ['chapter', JSON.stringify({ version: 1, catalog: { courses: [course('droit'), course('algo')] } })],
  ]) assert.deepEqual(after(name, next), [next, full], name);
});

test('a copy to the Drive that could not be made is not said to be done', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const data = join(dir, 'gone');
  createLibrary(data).saveSettings({ drive: join(dir, 'unplugged') });
  const api = createApi(data, { run: async () => 'ok' });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/drive/export`, { method: 'POST', body: '{}' });
  assert.equal(res.ok, false);
});
