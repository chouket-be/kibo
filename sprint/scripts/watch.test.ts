import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Runner } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { createPreparer } from '../server/prepare';
import { createWatcher } from '../server/watch';

const dir = mkdtempSync(join(tmpdir(), 'sprint-watch-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function setup(name: string) {
  const drive = join(dir, name, 'drive'), data = join(dir, name, 'data');
  mkdirSync(join(drive, 'Cours'), { recursive: true });
  const lib = createLibrary(data);
  const exam = { id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: ['Cours'] };
  lib.saveSettings({ step: 'done', drive, exams: [exam] });
  const calls = { outline: 0, chapter: 0 };
  const world = { quota: 90 as number | null, fail: false };
  const run: Runner = async (ask) => {
    const schema = ask.schema as { properties: Record<string, unknown> };
    if (schema.properties.chapters) {
      calls.outline++;
      if (world.fail) throw new Error('panne');
      const files = [...ask.prompt.matchAll(/^(\d+)\. /gm)].filter((m) => ask.prompt.indexOf(m[0]) > ask.prompt.indexOf('<material>')).map((m) => Number(m[1]));
      const existing = ask.prompt.includes('already has these chapters') ? { existing: 0 } : {};
      return { chapters: [{ title: 'Un', description: '', files, ...existing }], examFiles: [] };
    }
    if (schema.properties.verdicts) return { verdicts: [...ask.prompt.matchAll(/^\[(\w\d+)\]/gm)].map(([, id]) => ({ id, holds: true })) };
    calls.chapter++;
    return { title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] };
  };
  const preparer = createPreparer(lib, run, join(dir, name), () => {});
  const watcher = createWatcher({ library: lib, preparer, quota: async () => world.quota, home: dir });
  const idle = async () => {
    while (preparer.state().running) await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(preparer.state().errors, []);
  };
  const scan = async (times = 1) => {
    for (let i = 0; i < times; i++) await watcher.scan(), await idle();
  };
  const put = (file: string, text: string, at = 1_000_000) => {
    const path = join(drive, 'Cours', file);
    writeFileSync(path, text);
    utimesSync(path, at, at);
    return path;
  };
  const names = () => lib.sources('c1').map((s) => s.name).sort();
  return { data, drive, lib, exam, watcher, preparer, scan, idle, put, names, calls, world };
}

test('a new file is studied once it has stopped moving', async () => {
  const s = setup('new');
  s.put('a.txt', 'un');
  await s.scan();
  assert.deepEqual(s.names(), []);
  s.put('a.txt', 'un deux', 1_000_100);
  await s.scan();
  assert.deepEqual(s.names(), [], 'still being copied');
  await s.scan();
  assert.deepEqual(s.names(), ['a.txt']);
  assert.equal(s.lib.courses()[0].chapters.length, 1);
  assert.deepEqual(s.watcher.state().news.map((n) => [n.name, n.kind, n.where]), [['a.txt', 'added', 'Un']]);
  await s.scan(2);
  assert.deepEqual(s.calls, { outline: 1, chapter: 1 }, 'nothing new, nothing asked');
});

test('a changed file takes the place of the old one', async () => {
  const s = setup('changed');
  s.put('a.txt', 'version une');
  await s.scan(2);
  const old = s.lib.sources('c1')[0].id;
  s.put('a.txt', 'version deux', 1_000_200);
  await s.scan(2);
  const [now] = s.lib.sources('c1');
  assert.equal(s.lib.sources('c1').length, 1);
  assert.notEqual(now.id, old);
  assert.deepEqual(s.lib.outline('c1').chapters[0].files, [now.id]);
  assert.deepEqual(s.calls, { outline: 1, chapter: 2 }, 'the chapter is rewritten, the plan is not asked again');
  assert.deepEqual(s.watcher.state().news.map((n) => n.kind), ['replaced'], 'the old version is no longer news');
});

test('nothing is erased with the Drive, and nothing removed in Tiwi comes back', async () => {
  const s = setup('removed');
  const a = s.put('a.txt', 'un');
  s.put('b.txt', 'deux');
  await s.scan(2);
  rmSync(a);
  await s.scan(2);
  assert.deepEqual(s.names(), ['a.txt', 'b.txt']);
  s.lib.removeSource('c1', s.lib.sources('c1').find((x) => x.name === 'b.txt')!.id);
  await s.scan(2);
  s.put('b.txt', 'deux bis', 1_000_300);
  await s.scan(2);
  await s.watcher.take(s.exam);
  assert.deepEqual(s.names(), ['a.txt']);
  // Choosing the folder again is asking for it again
  s.lib.saveSettings({ exams: [{ ...s.exam, folders: [] }] });
  await s.scan();
  await s.watcher.take(s.exam);
  assert.deepEqual(s.names(), ['a.txt', 'b.txt']);
});

test('the wizard takes the files at once', async () => {
  const s = setup('wizard');
  s.put('a.txt', 'un');
  await s.watcher.take(s.exam);
  assert.deepEqual(s.names(), ['a.txt']);
});

test('with the quota nearly spent the file waits, and a failure is tried again', async () => {
  const s = setup('quota');
  s.world.quota = 5;
  s.put('a.txt', 'un');
  await s.scan(2);
  assert.deepEqual(s.names(), ['a.txt']);
  assert.equal(s.calls.outline, 0);
  assert.equal(s.watcher.state().waiting, 'quota');
  s.world.quota = null;
  s.world.fail = true;
  await s.scan();
  assert.equal(s.watcher.state().waiting, 'error');
  s.world.fail = false;
  await s.scan();
  assert.equal(s.watcher.state().waiting, null);
  assert.equal(s.lib.courses()[0].chapters.length, 1);
});

test('a Google document is announced, and again when it changes', async () => {
  const s = setup('google');
  const path = s.put('Notes.gdoc', JSON.stringify({ doc_id: 'ID1' }));
  await s.scan(2);
  assert.deepEqual(s.watcher.state().google, [{ courseId: 'c1', title: 'Droit', count: 1, lastFetchedAt: null }]);
  const [doc] = s.watcher.googlePending('c1');
  assert.match(doc.url, /document\/d\/ID1/);
  const file = s.lib.addSource('c1', 'Notes.txt', Buffer.from('export un'), 'web')!;
  s.watcher.googleFetched('c1', doc.url, file.id, doc.mtime);
  await s.scan();
  assert.deepEqual(s.watcher.googlePending('c1'), []);
  assert.equal(s.watcher.state().google[0].count, 0);
  assert.equal(s.lib.courses()[0].chapters.length, 1);
  const firstFetch = s.watcher.state().google[0].lastFetchedAt!;
  assert.ok(Math.abs(Date.now() - Date.parse(firstFetch)) < 30_000);
  assert.equal(statSync(path).mtimeMs, 1_000_000_000);
  const [refresh] = s.watcher.googlePending('c1', true);
  assert.equal(refresh?.url, doc.url);
  const remote = s.lib.addSource('c1', 'Notes.txt', Buffer.from('new remote revision, unchanged shortcut'), 'web')!;
  s.watcher.googleFetched('c1', refresh.url, remote.id, refresh.mtime);
  await s.scan();
  assert.deepEqual(s.lib.sources('c1').map((x) => x.id), [remote.id]);
  assert.deepEqual(s.lib.outline('c1').chapters[0].files, [remote.id]);
  assert.ok(Date.parse(s.watcher.state().google[0].lastFetchedAt!) >= Date.parse(firstFetch));
  utimesSync(path, statSync(path).atime, 2_000_000);
  await s.scan();
  assert.equal(s.watcher.state().google[0].count, 1);
  const next = s.lib.addSource('c1', 'Notes.txt', Buffer.from('export deux'), 'web')!;
  const [updated] = s.watcher.googlePending('c1');
  s.watcher.googleFetched('c1', updated.url, next.id, updated.mtime);
  await s.scan();
  assert.deepEqual(s.lib.sources('c1').map((x) => x.id), [next.id]);
  s.lib.saveSettings({ exams: [{ ...s.exam, folders: [] }] });
  assert.deepEqual(s.watcher.googlePending('c1', true), [], 'an unfollowed folder no longer grants a refresh');
  assert.deepEqual(s.watcher.state().google, []);
});

test('a folder of the computer is followed without any Drive', async () => {
  const s = setup('local');
  const folder = join(dir, 'local', 'mine');
  const deep = join(folder, 'a/b/c/d/e/f');
  mkdirSync(deep, { recursive: true });
  mkdirSync(join(folder, 'node_modules/x'), { recursive: true });
  writeFileSync(join(folder, 'node_modules/x/readme.md'), 'no');
  writeFileSync(join(deep, 'deep.txt'), 'deep');
  writeFileSync(join(dir, 'local', 'secret.txt'), 'secret');
  symlinkSync(join(dir, 'local', 'secret.txt'), join(folder, 'way-out.txt'));
  s.lib.saveSettings({ drive: null, exams: [{ ...s.exam, folders: [folder] }] });
  await s.scan(2);
  assert.deepEqual(s.names(), ['deep.txt']);
  writeFileSync(join(folder, 'new.txt'), 'new');
  await s.scan(2);
  assert.deepEqual(s.names(), ['deep.txt', 'new.txt']);
  writeFileSync(join(folder, 'new.txt'), 'new and longer');
  await s.scan(2);
  assert.deepEqual(s.watcher.state().news.map((n) => [n.name, n.kind])[0], ['new.txt', 'replaced']);
});

test('a followed Notion page brings its pages into the course', async () => {
  const { lib, scan, names, data } = setup('notion');
  lib.saveSettings({ exams: lib.settings().exams.map((e) => ({ ...e, folders: ['notion:abc123/Essai'] })) });
  await scan(2);
  assert.deepEqual(names(), [], 'not read from Notion yet');
  mkdirSync(join(data, 'notion', 'abc123'), { recursive: true });
  writeFileSync(join(data, 'notion', 'abc123', 'Essai.md'), '# Essai\n\ntexte');
  await scan(2);
  assert.deepEqual(names(), ['Essai.md']);
});
