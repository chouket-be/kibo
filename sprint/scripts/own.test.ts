/** A course of the student's own: the engine holds none of its text, the window sends it. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Chapter, CourseMeta } from '../src/types/course';
import type { Ask } from '../server/agents/types';
import { createCoach } from '../server/coach';
import { createStore } from '../server/store';

const dir = mkdtempSync(join(tmpdir(), 'sprint-own-'));
after(() => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(dir, 'summaries'));
const store = createStore(join(dir, 'data'));

const chapter = {
  id: 'ch1', courseId: 'mine', num: 4, title: 'Queues', sources: [], summary: '', glossary: [], flashcards: [], quiz: [],
  sections: [{ id: 's1', title: 'Little', markdown: 'L = lambda W' }],
  exercises: [{ id: 'e1', title: 'M/M/1', source: 'TP', difficulty: 'medium', statement: 'Find mu.', hints: [], solution: 'mu = 2/3' }],
} as Chapter;
const course = { id: 'mine', code: 'X1', title: 'Performance', exam: { dateIso: '2027-01-10', format: 'Written' }, chapters: [chapter] } as unknown as CourseMeta;
const ref = { courseId: 'mine', chapterId: 'ch1' };
const asks: Ask[] = [];
const coach = createCoach(
  store,
  async (ask) => (asks.push(ask), ask.schema ? { awarded: [{ points: 7, comment: 'ok' }], mistake: 'calculation', feedback: 'f', sectionId: 's1' } : 'written'),
  join(dir, 'summaries')
);

test('an exercise of the course is marked against its solution, and counts in the profile', async () => {
  const { id } = coach.own(ref, chapter, 'e1', true);
  const mark = await coach.grade(id, 'mu = 1');
  assert.deepEqual([mark.got, mark.points, mark.score, mark.help, mark.sectionId], [7, 10, 0.7, true, 's1']);
  assert.match(asks.find((a) => a.schema)!.prompt, /Find mu\.[\s\S]*mu = 2\/3[\s\S]*mu = 1/);
  assert.match(readFileSync(store.file('log.jsonl'), 'utf8'), /"type":"answer".*"key":"mine:ch1"/);
});

test('it is not asked again as an exercise of the assistant', () => {
  const bank = store.readJson<Record<string, { mock?: string; answer?: string }>>('exercises.json', {});
  assert.ok(Object.values(bank).every((e) => e.mock === 'own'));
});

test('only an exercise of that chapter is taken', () => {
  assert.throws(() => coach.own(ref, chapter, 'other', false));
  assert.throws(() => coach.own({ ...ref, chapterId: '../x' }, chapter, 'e1', false));
});

test('the synthesis is written from the text that was sent', async () => {
  asks.length = 0;
  assert.equal(await coach.summary(ref, undefined, { course, chapter }), 'written');
  assert.match(asks[0].prompt, /L = lambda W/);
  await assert.rejects(() => coach.summary({ courseId: 'mine', chapterId: 'none' }));
});
