import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setCourses } from '../src/data';
import type { CourseMeta } from '../src/types/course';
import { driveFiles } from '../server/api';
import { createAudio } from '../server/audio';
import { createCoach, stampOf } from '../server/coach';
import { setImmediate } from 'node:timers/promises';
import type { Runner } from '../server/agents/types';
import { createStore } from '../server/store';

const dir = mkdtempSync(join(tmpdir(), 'sprint-stale-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const load = (text: string) =>
  setCourses([{ id: 'c1', code: 'C', title: 'Droit', language: 'fr', exam: { dateIso: '2027-01-10T09:00:00', format: 'Written', conditions: '' }, chapters: [{ id: 'ch01', num: 1, courseId: 'c1', title: 'Un', sections: [{ id: 's1', title: 'A', markdown: text }], exercises: [], flashcards: [], quiz: [], glossary: [] }] } as unknown as CourseMeta]);

const ref = { courseId: 'c1', chapterId: 'ch01' };

function coach(name: string) {
  const data = join(dir, name);
  const summaries = join(data, 'summaries');
  mkdirSync(summaries, { recursive: true });
  let n = 0;
  const run: Runner = async (ask) => (ask.schema ? { question: `Question ${++n}`, criteria: [{ text: 'x', points: 1 }], modelAnswer: 'r', finalValues: [] } : `Résumé ${++n}`);
  return { summaries, coach: createCoach(createStore(data), run, summaries) };
}

test('reading a kept summary never runs the assistant or refreshes an out-of-date file', async () => {
  load('before');
  const { summaries } = coach('kept');
  const file = join(summaries, 'c1-ch01.md');
  const store = createStore(join(summaries, '..'));
  await createCoach(store, async () => 'Written before disconnecting', summaries).summary(ref);

  let writes = 0;
  const c = createCoach(store, async () => { writes++; return 'Must not be written'; }, summaries);
  const read = () => c.summary(ref, undefined, undefined, { kept: true, force: true });
  assert.equal(await read(), 'Written before disconnecting');
  load('after');
  assert.equal(await read(), '');
  assert.equal(readFileSync(file, 'utf8'), 'Written before disconnecting');
  rmSync(file);
  assert.equal(await read(), '');
  assert.equal(writes, 0);
});

test('a summary is written again once its chapter has changed', async () => {
  load('avant');
  const { coach: c } = coach('summary');
  assert.equal(await c.summary(ref), 'Résumé 1');
  assert.equal(await c.summary(ref), 'Résumé 1');
  load('après');
  assert.equal(await c.summary(ref), 'Résumé 2');
});

const library = (markdown: string) => ({ courses: () => [{ id: 'c1', code: 'C', title: 'Droit', chapters: [{ id: 'ch01', num: 1, title: 'Un', sections: [{ title: 'A', markdown }] }], exam: { dateLabel: '', timeLabel: '', format: 'Written', conditions: '' } }] }) as never;

test('a summary of the previous version is written again, and kept when that fails', async () => {
  load('avant');
  const { summaries } = coach('legacy');
  const file = join(summaries, 'c1-ch01.md');
  writeFileSync(file, 'Ancien');
  writeFileSync(`${file}.from`, stampOf({ sections: [{ title: 'A', markdown: 'avant' }] } as never));
  const store = createStore(join(summaries, '..'));
  assert.doesNotMatch(driveFiles(library('avant'), store, summaries)[0].files['Résumés'], /Ancien/);
  for (const run of [async () => Promise.reject(new Error('down')), async () => ' ']) {
    await assert.rejects(createCoach(store, run as Runner, summaries).summary(ref));
    assert.equal(readFileSync(file, 'utf8'), 'Ancien');
  }
  assert.equal(await createCoach(store, async () => 'Neuf', summaries).summary(ref), 'Neuf');
  assert.match(driveFiles(library('avant'), store, summaries)[0].files['Résumés'], /Neuf/);
});

test('a summary is outdated by another style or a correction taken back', async () => {
  load('avant');
  const { coach: c, summaries } = coach('inputs');
  const store = createStore(join(summaries, '..'));
  const exported = () => driveFiles(library('avant'), store, summaries)[0].files['Résumés'];
  store.saveFixes('c1:ch01', [{ was: 'a', now: 'b' }]);
  await c.summary(ref);
  store.saveFixes('c1:ch01', []);
  assert.doesNotMatch(exported(), /Résumé 1/);
  await c.summary(ref);
  assert.match(exported(), /Résumé 2/);
  store.writeJson('styles.json', { courses: { c1: { density: -1 } }, chapters: {} });
  assert.doesNotMatch(exported(), /Résumé 2/);
});

test('the Drive keeps the caption of a figure and no interactive answer', async () => {
  load('avant');
  const { summaries } = coach('figures');
  const store = createStore(join(summaries, '..'));
  const sheet = 'Texte.\n\n```kibo-flow\n{"caption":"Le trajet","steps":["a","b"]}\n```\n\n```tiwi-reveal\n{"q":"Q ?","a":"Secret"}\n```\n\nFin.';
  await createCoach(store, async () => sheet, summaries).summary(ref);
  const out = driveFiles(library('avant'), store, summaries)[0].files['Résumés'];
  assert.match(out, /Texte\.[\s\S]*_Figure : Le trajet_[\s\S]*Fin\./);
  assert.doesNotMatch(out, /Secret|tiwi-|steps/);
});

test('reopened while it is written, with a level that moved, a summary is written once', async () => {
  load('avant');
  const { summaries } = coach('reopened');
  const done: ((text: string) => void)[] = [];
  const c = createCoach(createStore(join(summaries, '..')), () => new Promise<string>((r) => done.push(r)), summaries);
  const first = c.summary(ref, { level: 12, started: true, state: {} });
  const again = c.summary(ref, { level: 30, started: true, state: {} });
  assert.equal(done.length, 1);
  done[0]('once');
  assert.deepEqual(await Promise.all([first, again]), ['once', 'once']);
  assert.equal(await c.summary(ref), 'once');
  assert.equal(done.length, 1);
});

test('entering a chapter writes again only a summary that exists and is out of date', async () => {
  load('avant');
  const { coach: c } = coach('passive');
  const enter = () => c.summary(ref, undefined, undefined, { refresh: true });
  assert.equal(await enter(), '', 'never asked for: nothing is written');
  assert.equal(await c.summary(ref), 'Résumé 1');
  assert.equal(await enter(), 'Résumé 1');
  load('après');
  assert.equal(await enter(), 'Résumé 2');
});

test('writings from different inputs are not shared, and the older does not replace the newer', async () => {
  load('avant');
  const { summaries } = coach('flight');
  const done: ((text: string) => void)[] = [];
  let style = 'one';
  const c = createCoach(createStore(join(summaries, '..')), () => new Promise<string>((r) => done.push(r)), summaries, () => style);
  const first = c.summary(ref), same = c.summary(ref);
  style = 'two';
  const second = c.summary(ref);
  assert.equal(done.length, 2);
  done[1]('second');
  done[0]('first');
  assert.deepEqual(await Promise.all([first, same, second]), ['first', 'first', 'second']);
  assert.equal(readFileSync(join(summaries, 'c1-ch01.md'), 'utf8'), 'second');
});

test('an exercise prepared ahead is not served once its chapter has changed', async () => {
  load('avant');
  const { coach: c } = coach('exercise');
  c.prepare(ref, {});
  await new Promise((r) => setTimeout(r, 20));
  load('après');
  assert.equal((await c.next(ref, {})).question, 'Question 2');
  // Even one already on screen is written again: its correction may no longer be true
  load('encore');
  assert.equal((await c.next(ref, {})).question, 'Question 3');
});

test('after a revision, old corrections are no longer exported to the Drive', async () => {
  load('avant');
  const { coach: c, summaries } = coach('retired');
  const data = join(summaries, '..');
  const exercise = await c.next(ref, {});
  const store = createStore(data);
  const bank = store.readJson<Record<string, Record<string, unknown>>>('exercises.json', {});
  store.writeJson('exercises.json', { [exercise.id]: { ...bank[exercise.id], answer: 'ma réponse' } });
  await c.summary(ref);
  const library = { courses: () => [{ id: 'c1', code: 'C', title: 'Droit', chapters: [{ id: 'ch01', num: 1, title: 'Un', sections: [{ title: 'A', markdown: 'avant' }] }], exam: { dateLabel: '', timeLabel: '', format: 'Written', conditions: '' } }] } as never;
  const exported = () => driveFiles(library, store, summaries)[0].files;
  assert.match(exported()['Exercices corrigés'], /ma réponse/);
  c.retire(ref);
  load('après');
  const changed = { courses: () => [{ id: 'c1', code: 'C', title: 'Droit', chapters: [{ id: 'ch01', num: 1, title: 'Un', sections: [{ title: 'A', markdown: 'après' }] }], exam: { dateLabel: '', timeLabel: '', format: 'Written', conditions: '' } }] } as never;
  const now = driveFiles(changed, store, summaries)[0].files;
  assert.doesNotMatch(now['Exercices corrigés'], /ma réponse/);
  assert.doesNotMatch(now['Résumés'], /Résumé \d/);
});

test('after something is forgotten, neither the Drive nor the cache keeps serving it', async () => {
  load('avant');
  const { coach: c, summaries } = coach('forgot');
  const data = join(summaries, '..');
  const store = createStore(data);
  const library = { courses: () => [{ id: 'c1', code: 'C', title: 'Droit', chapters: [{ id: 'ch01', num: 1, title: 'Un', sections: [{ title: 'A', markdown: 'avant' }] }], exam: { dateLabel: '', timeLabel: '', format: 'Written', conditions: '' } }] } as never;
  const exported = () => driveFiles(library, store, summaries)[0].files;
  store.setNote('c1:ch01', '- Confuses dol and faute');
  store.writeJson('audio.json', { 'c1-ch01-1': { id: 'c1-ch01-1', courseId: 'c1', chapterId: 'ch01', at: 1, label: '', ready: true, script: '' } });
  assert.equal(await c.summary(ref), 'Résumé 1');
  assert.match(exported()['Points faibles'], /Confuses dol/);
  store.saveFixes('c1:ch01', [{ was: 'Confuses dol and faute', now: null }]);
  assert.doesNotMatch(exported()['Points faibles'], /Confuses dol/);
  assert.doesNotMatch(exported()['Résumés'], /Résumé 1/);
  assert.equal(createAudio(store, { run: async () => '', narrate: async () => Buffer.alloc(0), credits: async () => null }).list().length, 0);
  assert.equal(await c.summary(ref), 'Résumé 2');
  assert.match(exported()['Résumés'], /Résumé 2/);
});

test('a new source invalidates a recording even without a retirement event', async () => {
  load('before');
  const store = createStore(join(dir, 'audio-source'));
  const audio = createAudio(store, { run: async () => ({ script: 'One spoken sentence. '.repeat(40) }), narrate: async () => Buffer.alloc(1), credits: async () => null });
  await audio.start(ref);
  await setImmediate();
  assert.equal(audio.list().length, 1);
  load('after');
  assert.equal(audio.list().length, 0);
});

test('a recording made before a revision is no longer offered', () => {
  load('avant');
  const store = createStore(join(dir, 'audio'));
  store.writeJson('audio.json', { 'c1-ch01-1': { id: 'c1-ch01-1', courseId: 'c1', chapterId: 'ch01', at: 1, label: '', ready: true, script: '' } });
  const audio = createAudio(store, { run: async () => '', narrate: async () => Buffer.alloc(0), credits: async () => null });
  assert.equal(audio.list().length, 1);
  audio.retire(ref);
  assert.equal(audio.list().length, 0);
});
