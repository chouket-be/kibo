/** A course of the student's own: the engine holds none of its text, the window sends it. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setCourses } from '../src/data';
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
const course = { id: 'mine', code: 'X1', title: 'Performance', plannedChapters: [], exam: { dateIso: '2027-01-10', format: 'Written' }, chapters: [chapter] } as unknown as CourseMeta;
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

test('the text typed in the window wins over the chapter the engine holds', async () => {
  const typed = { ...chapter, courseId: 'held', sections: [{ id: 's1', title: 'Typed', markdown: 'typed by hand' }] };
  setCourses([{ ...course, id: 'held', chapters: [{ ...typed, sections: chapter.sections }] }]);
  await coach.summary({ courseId: 'held', chapterId: 'ch1' }, undefined, { course, chapter: typed });
  assert.match(asks.at(-1)!.prompt, /typed by hand/);
  setCourses([]);
});

test('the chat reads the text that was sent, and the exercise on screen', async () => {
  asks.length = 0;
  await coach.chat({ mode: 'coach', ref, chapter, course, message: 'What is W?', history: [], exerciseId: 'e1' });
  assert.match(asks[0].system, /L = lambda W[\s\S]*Exercise on screen: Find mu\./);
});

test('a hint asked in the chat makes the exercise count as helped, without showing the solution first', async () => {
  const other = { ...chapter, exercises: [{ ...chapter.exercises[0], id: 'e2', statement: 'Find rho.', solution: 'rho = 0.5' }] } as Chapter;
  asks.length = 0;
  await coach.chat({ mode: 'hints-only', ref, chapter: other, course, message: 'A hint?', history: [], exerciseId: 'e2' });
  assert.doesNotMatch(asks[0].system, /rho = 0\.5/);
  const { id } = coach.own(ref, other, 'e2', false);
  assert.equal((await coach.grade(id, 'rho = 0.5')).help, true);
});

test('once marked, the chat knows what the student answered', async () => {
  const { id } = coach.own(ref, chapter, 'e1', false);
  await coach.grade(id, 'mu = 0.66');
  asks.length = 0;
  await coach.chat({ mode: 'coach', ref, chapter, course, message: 'Why?', history: [], exerciseId: 'e1' });
  assert.match(asks[0].system, /Student answer: mu = 0\.66[\s\S]*Model answer: mu = 2\/3/);
});
