import assert from 'node:assert/strict';
import { DEFAULT_STATE } from '../src/store/state';
import { reviewPriority, reviewTarget } from '../src/utils/priority';
import type { Chapter } from '../src/types/course';
import type { Mastery } from '../src/utils/mastery';
import type { ChapterOutlook, CourseOutlook } from '../src/utils/planner';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};

const mastery = (patch: Partial<Mastery> = {}): Mastery => ({
  level: 40, started: true, checked: true, toCheck: false, recurring: 0, studyDays: 1, quizAnswered: 0, failedExercises: 0, openErrors: 0, difficult: false, ...patch,
});
const chapter = (key: string, patch: Partial<Mastery> = {}, more: { projected?: number; weight?: number } = {}): ChapterOutlook => {
  const [courseId, id] = key.split(':');
  const m = mastery(patch);
  return { key, courseId, chapter: { id, courseId, num: 1, title: id, sources: [], summary: '', sections: [], glossary: [], flashcards: [], quiz: [], exercises: [], weight: more.weight }, mastery: m, projected: more.projected ?? m.level };
};
const plan = (chapters: ChapterOutlook[], daysLeft: Record<string, number> = {}) => ({
  chapters,
  courses: [...new Set(chapters.map((c) => c.courseId))].map((courseId) => ({ courseId, daysLeft: daysLeft[courseId] ?? 10 }) as CourseOutlook),
});
const order = (chapters: ChapterOutlook[], daysLeft?: Record<string, number>) => reviewPriority(plan(chapters, daysLeft)).map((p) => p.key);

test('the nearer exam comes first', () => {
  assert.deepEqual(order([chapter('late:a'), chapter('soon:a')], { late: 30, soon: 3 }), ['soon:a', 'late:a']);
});

test('the heavier chapter and the weaker one come first', () => {
  assert.deepEqual(order([chapter('c:light'), chapter('c:heavy', {}, { weight: 3 })]), ['c:heavy', 'c:light']);
  assert.deepEqual(order([chapter('c:good', { level: 70 }), chapter('c:weak', { level: 20 })]), ['c:weak', 'c:good']);
});

test('mistakes that come back and a real difficulty raise a chapter', () => {
  assert.deepEqual(order([chapter('c:plain'), chapter('c:again', { recurring: 2 })]), ['c:again', 'c:plain']);
  assert.deepEqual(order([chapter('c:plain'), chapter('c:hard', { difficult: true })]), ['c:hard', 'c:plain']);
});

test('a chapter the plan will catch up stays listed, after one it will not', () => {
  assert.deepEqual(order([chapter('c:planned', {}, { projected: 85 }), chapter('c:left', {}, { projected: 40 })]), ['c:left', 'c:planned']);
});

test('past exams, solid chapters and chapters never worked on are left out', () => {
  assert.deepEqual(order([chapter('past:a'), chapter('c:solid', { level: 90 }), chapter('c:new', { level: 0, started: false })], { past: -1 }), []);
});

test('an exam without a date is listed after the dated ones', () => {
  assert.deepEqual(order([chapter('tba:a'), chapter('dated:a')], { tba: NaN, dated: 40 }), ['dated:a', 'tba:a']);
});

test('each line says why', () => {
  const why = (patch: Partial<Mastery>) => reviewPriority(plan([chapter('c:a', patch)]))[0].reason;
  assert.deepEqual(why({ recurring: 2, openErrors: 3 }), { kind: 'recurring', n: 2 });
  assert.deepEqual(why({ openErrors: 3, failedExercises: 1 }), { kind: 'errors', n: 3 });
  assert.deepEqual(why({ failedExercises: 1 }), { kind: 'failed', n: 1 });
  assert.deepEqual(why({ checked: false, toCheck: true }), { kind: 'unchecked' });
  assert.deepEqual(why({ level: 55 }), { kind: 'level', n: 55 });
});

test('open mistakes keep a solid chapter listed, last', () => {
  assert.deepEqual(order([chapter('c:solid', { level: 90, openErrors: 1 }), chapter('c:weak')]), ['c:weak', 'c:solid']);
});

test('an exam said to be without a date gives no countdown', () => {
  const [p] = reviewPriority(plan([chapter('tba:a')], { tba: 2 }), undefined, new Set(['tba']));
  assert.equal(p.daysLeft, undefined);
});

const two: Chapter = {
  id: 'a', courseId: 'c', num: 1, title: 'a', sources: [], summary: '', glossary: [], flashcards: [],
  sections: [{ id: 's1', title: 'one', markdown: '', questionIds: ['q1'], exerciseIds: [] }, { id: 's2', title: 'two', markdown: '', questionIds: ['q2'], exerciseIds: ['e1'] }],
  quiz: [{ id: 'q1', type: 'tf', q: 'x', answer: true, explain: '' }, { id: 'q2', type: 'tf', q: 'y', answer: true, explain: '' }],
  exercises: [{ id: 'e1', title: '', source: '', difficulty: 'easy', statement: '', hints: [], solution: '' }],
};
const miss = { correct: false, attempts: 1, lastAnswered: 1, missedAt: 1 };

test('the button opens the section that was missed', () => {
  assert.deepEqual(reviewTarget(two, { ...DEFAULT_STATE, quizResults: { 'c:a:q2': miss } }), { tab: 'study', section: 's2' });
  assert.deepEqual(reviewTarget(two, { ...DEFAULT_STATE, exerciseGrades: { 'c:a:e1': { grade: 'failed', at: 1 } } }), { tab: 'study', section: 's2' });
  assert.deepEqual(reviewTarget(two, DEFAULT_STATE), { tab: 'study' });
});

console.log(`Priority: ${passed} tests passed`);
