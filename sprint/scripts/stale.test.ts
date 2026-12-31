import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setCourses } from '../src/data';
import type { CourseMeta } from '../src/types/course';
import { driveFiles } from '../server/api';
import { createAudio } from '../server/audio';
import { createCoach } from '../server/coach';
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

test('a summary is written again once its chapter has changed', async () => {
  load('avant');
  const { coach: c } = coach('summary');
  assert.equal(await c.summary(ref), 'Résumé 1');
  assert.equal(await c.summary(ref), 'Résumé 1');
  load('après');
  assert.equal(await c.summary(ref), 'Résumé 2');
});

test('a summary written by the previous version is kept until its chapter changes', async () => {
  load('avant');
  const { coach: c, summaries } = coach('legacy');
  writeFileSync(join(summaries, 'c1-ch01.md'), 'Ancien');
  c.adopt();
  assert.equal(await c.summary(ref), 'Ancien');
  load('après');
  assert.equal(await c.summary(ref), 'Résumé 1');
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

test('a recording made before a revision is no longer offered', () => {
  load('avant');
  const store = createStore(join(dir, 'audio'));
  store.writeJson('audio.json', { 'c1-ch01-1': { id: 'c1-ch01-1', courseId: 'c1', chapterId: 'ch01', at: 1, label: '', ready: true, script: '' } });
  const audio = createAudio(store, { run: async () => '', narrate: async () => Buffer.alloc(0), credits: async () => null });
  assert.equal(audio.list().length, 1);
  audio.retire(ref);
  assert.equal(audio.list().length, 0);
});
