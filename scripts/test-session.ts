import assert from 'node:assert/strict';
import { assistantFor } from '../src/assistant/context';
import { sessionSteps, stepAfter } from '../src/session/steps';
import { DEFAULT_STATE, type StudyPersistedState } from '../src/store/state';
import type { Chapter } from '../src/types/course';
import { parseHash, routeToHash } from '../src/utils/router';

let n = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    n++;
  } catch (err) {
    console.error('FAIL', name, (err as Error).message);
    process.exitCode = 1;
  }
};

const chapter: Chapter = {
  id: 'ch1', courseId: 'c', num: 1, title: 'Graphs', sources: [], summary: '',
  sections: [{ id: 's1', title: 'S', markdown: 'x' }], glossary: [],
  flashcards: [{ id: 'f1', q: 'q', a: 'a' }],
  quiz: [{ id: 'q1', type: 'tf', q: 'q', answer: true, explain: '' }],
  exercises: [{ id: 'e1', title: 't', source: 's', difficulty: 'easy', statement: 'x', hints: [], solution: 'y' }],
};
const now = Date.parse('2027-01-05T10:00:00');
const state = (patch: Partial<StudyPersistedState> = {}): StudyPersistedState => ({ ...DEFAULT_STATE, ...patch });
const ids = (steps: { id: string }[]) => steps.map((s) => s.id);

test('the courses and the profile have their own address', () => {
  for (const name of ['courses', 'profile'] as const) assert.deepEqual(parseHash(routeToHash({ name })), { name });
});

test('a session to learn goes through every activity of the chapter', () => {
  assert.deepEqual(ids(sessionSteps(chapter, 'learn', state(), now, true)), ['summary', 'exercises', 'cards', 'recall', 'quiz']);
  assert.deepEqual(ids(sessionSteps(chapter, 'review', state(), now, true)), ['cards', 'quiz', 'exercises']);
});

test('a step with nothing to do, or that needs an absent assistant, is not shown', () => {
  const bare = { ...chapter, exercises: [], flashcards: [] };
  assert.deepEqual(ids(sessionSteps(bare, 'learn', state(), now, false)), ['summary', 'quiz']);
  assert.deepEqual(ids(sessionSteps(bare, 'exam-warmup', state(), now, false)), ['summary']);
});

test('a step is ticked from the results of the day, or once passed', () => {
  const done = state({
    readSections: { 'c:ch1:s1': true },
    quizResults: { 'c:ch1:q1': { correct: true, attempts: 1, lastAnswered: now } },
    exerciseGrades: { 'c:ch1:e1': { grade: 'alone', at: now - 86_400_000 * 2 } },
    sm2Cards: { 'c:ch1:f1': { interval: 3, ease: 2.5, reps: 1, lapses: 0, due: now + 1, lastReviewed: now } },
  });
  const ticked = sessionSteps(chapter, 'learn', done, now, true);
  assert.deepEqual(ticked.map((s) => s.done), [true, false, true, false, true]);
  assert.equal(sessionSteps(chapter, 'learn', state(), now, true, ['recall'])[3].done, true);
});

test('after a step comes the next one not done; after the last one, nothing', () => {
  const steps = sessionSteps(chapter, 'learn', state(), now, true, ['exercises']);
  assert.equal(stepAfter(steps, 'summary')?.id, 'cards');
  assert.equal(stepAfter(steps, 'quiz'), undefined);
});

test('each course of the engine has its setup address, and so has a new one', () => {
  for (const setupId of ['new', 'calgo001']) assert.deepEqual(parseHash(routeToHash({ name: 'course-setup', setupId }), new Set(['other'])), { name: 'course-setup', setupId });
});

const chapterRoute = (tab: 'study' | 'exercises') => ({ name: 'chapter', courseId: 'c', chapterId: 'ch1', tab }) as const;

test('the assistant only hints during an exercise, and is off during a mock exam', () => {
  assert.equal(assistantFor(chapterRoute('exercises'), { engine: true })?.mode, 'hints-only');
  assert.equal(assistantFor(chapterRoute('study'), { engine: true })?.mode, 'coach');
  assert.equal(assistantFor({ name: 'course-exam', courseId: 'c' }, { engine: true }), null);
});

test('the assistant knows the chapter only of the courses it prepared', () => {
  assert.deepEqual(assistantFor(chapterRoute('study'), { engine: true })?.ref, { courseId: 'c', chapterId: 'ch1' });
  assert.equal(assistantFor(chapterRoute('study'), { engine: false, title: 'Graphs' })?.ref, undefined);
  assert.equal(assistantFor(chapterRoute('study'), { engine: false, title: 'Graphs' })?.screen, 'Chapter on screen: Graphs');
});

test('in a session the assistant listens to a recall, or examines', () => {
  assert.equal(assistantFor(chapterRoute('study'), { engine: true, step: 'recall' })?.mode, 'recall');
  assert.equal(assistantFor(chapterRoute('study'), { engine: true, step: 'oral' })?.mode, 'oral');
  assert.equal(assistantFor(chapterRoute('study'), { engine: false, step: 'oral' })?.mode, 'coach');
});

test('with an assistant there are always exercises, ticked from the corrected ones of the day', () => {
  const bare = { ...chapter, exercises: [] };
  assert.ok(ids(sessionSteps(bare, 'learn', state(), now, true)).includes('exercises'));
  const mark = { score: 1, help: false, mistake: 'none', at: now };
  const marked = state({ attempts: { 'c:ch1:a': mark, 'c:ch1:b': mark, 'c:ch1:d': mark, 'c:other:a': mark } });
  assert.equal(sessionSteps(bare, 'practice', marked, now, true)[0].done, true);
  assert.equal(sessionSteps(bare, 'practice', state({ attempts: { 'c:ch1:a': mark } }), now, true)[0].done, false);
});

test('once the exercise is marked the assistant explains, and it keeps knowing which one', () => {
  const open = assistantFor(chapterRoute('exercises'), { engine: true, exercise: { id: 'x1', marked: false } });
  assert.deepEqual([open?.mode, open?.exerciseId], ['hints-only', 'x1']);
  const marked = assistantFor(chapterRoute('exercises'), { engine: true, exercise: { id: 'x1', marked: true } });
  assert.deepEqual([marked?.mode, marked?.exerciseId], ['coach', 'x1']);
  assert.equal(assistantFor(chapterRoute('study'), { engine: true, exercise: { id: 'x1', marked: false } })?.exerciseId, undefined);
});

console.log(`Session: ${n} tests passed`);
