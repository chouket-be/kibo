import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { collect } from '../server/drive';
import type { Runner } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { createPreparer } from '../server/prepare';
import { createStore } from '../server/store';

const dir = mkdtempSync(join(tmpdir(), 'sprint-losses-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('an unreadable file is put aside, never written over', () => {
  const data = join(dir, 'broken');
  const store = createStore(data);
  writeFileSync(join(data, 'exercises.json'), '{"a":');
  assert.deepEqual(store.readJson('exercises.json', {}), {});
  store.writeJson('exercises.json', { b: 1 });
  const aside = readdirSync(data).find((f) => f.startsWith('exercises.json.broken-'));
  assert.equal(readFileSync(join(data, aside!), 'utf8'), '{"a":');

  const lib = createLibrary(data);
  writeFileSync(join(data, 'settings.json'), 'nope');
  assert.equal(lib.settings().step, 'welcome');
  assert.ok(readdirSync(data).some((f) => f.startsWith('settings.json.broken-')));
});

test('a folder with too many files says so', () => {
  const drive = join(dir, 'drive');
  mkdirSync(join(drive, 'Cours/a/b/c/d/e/f/g/h/i'), { recursive: true });
  for (const n of [1, 2, 3]) writeFileSync(join(drive, `Cours/${n}.txt`), String(n));
  assert.deepEqual(collect(drive, 'Cours', 10).left, ['Cours/a/b/c/d/e/f/g/h/i']);
  assert.match(collect(drive, 'Cours', 2).left.join(), /plus de 2 fichiers/);
});

test('course text too long for one chapter is reported', async () => {
  const lib = createLibrary(join(dir, 'long'));
  lib.saveSettings({ exams: [{ id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  const big = lib.addSource('c1', 'gros.txt', Buffer.from('mot '.repeat(80_000)), 'upload')!;
  const small = lib.addSource('c1', 'petit.txt', Buffer.from('fin'), 'upload')!;
  lib.saveOutline('c1', { chapters: [{ id: 'ch01', title: 'Un', description: '', files: [big.id, small.id], include: true }], examFiles: [] });
  const run: Runner = async () => ({ title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] });
  const p = createPreparer(lib, run, dir, () => {});
  await p.start();
  assert.deepEqual(lib.courses()[0].chapters[0].sourceCoverage?.files.map(({ name, status }) => [name, status]), [
    ['gros.txt', 'partial'],
    ['petit.txt', 'planned'],
  ]);
  // Older devices compare this signature with the whole plan, even when the text was truncated.
  const legacy = join(dir, 'long', 'courses', 'c1', 'chapters', 'ch01.json.files');
  assert.equal(readFileSync(legacy, 'utf8'), [big.id, small.id].sort().join());
  assert.deepEqual(lib.written('c1', 'ch01')!.files, [big.id]);
});
