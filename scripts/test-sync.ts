import assert from 'node:assert/strict';
import { mergeStates, stampChanges } from '../src/store/merge';
import type { StudyPersistedState } from '../src/store/useStudyStore';

let n = 0;
const test = (name: string, f: () => void) => { try { f(); n++; } catch (e) { console.error('FAIL', name, (e as Error).message); process.exitCode = 1; } };
const empty: StudyPersistedState = {
  version: 1, updatedAt: 0, readSections: {}, quizResults: {}, exercisesDone: {}, sm2Cards: {}, dayFeedbacks: {}, dayModes: {}, exerciseGrades: {},
  activity: {}, dayPlans: {}, pins: {}, highlights: {}, chapterNotes: {}, stamps: {}, lastVisited: null, theme: 'light', focusMode: false, readingFont: 'sans',
  reading: { size: 100, width: 'normal', spacing: 'normal', stepped: true },
};
/** A change made at time `t`, as the store does it. */
const act = (s: StudyPersistedState, t: number, change: Partial<StudyPersistedState>) => stampChanges(s, { ...s, ...change, updatedAt: t }, t);
const quiz = (s: StudyPersistedState, t: number, key: string, correct: boolean) => act(s, t, { quizResults: { ...s.quizResults, [key]: { correct, attempts: 1, lastAnswered: t } } });
/** The result does not depend on the side that merges. */
const both = (a: StudyPersistedState, b: StudyPersistedState) => {
  const x = mergeStates(a, b).state, y = mergeStates(b, a).state;
  for (const f of ['readSections', 'quizResults', 'exerciseGrades', 'dayModes', 'pins', 'highlights', 'chapterNotes', 'activity', 'stamps'] as const) assert.deepEqual(x[f], y[f], f);
  return x;
};

test('work done on two devices is kept', () => {
  const start = quiz(empty, 1000, 'q0', true);
  const m = both(quiz(start, 5000, 'laptop', true), act(quiz(start, 4000, 'phone', false), 4500, { readSections: { s1: true } }));
  assert.deepEqual(Object.keys(m.quizResults).sort(), ['laptop', 'phone', 'q0']); assert.equal(m.readSections.s1, true); assert.equal(m.updatedAt, 5000);
});
test('same question on both devices: the latest answer wins', () => {
  const m = both(quiz(empty, 5000, 'q', true), quiz(quiz(empty, 6000, 'q', false), 7000, 'other', true)); assert.equal(m.quizResults.q.correct, false);
});
test('a change without its own time: the latest wins, even from the device that worked less recently', () => {
  const start = act(empty, 1000, { readSections: { s: true }, dayModes: { d: 'normal' } });
  const a = act(start, 3000, { readSections: { s: false }, dayModes: { d: 'rest' } });
  const m = both(a, quiz(start, 9000, 'q', true)); assert.equal(m.readSections.s, false); assert.equal(m.dayModes.d, 'rest');
});
test('a removed highlight or grade does not come back, a newer one does', () => {
  const h = { sectionId: 's', start: 0, end: 4, quote: 'text', note: '', at: 1000 };
  const start = act(empty, 1000, { highlights: { h }, exerciseGrades: { e: { grade: 'failed', at: 1000 } } });
  const removed = act(start, 5000, { highlights: {}, exerciseGrades: {} });
  assert.deepEqual(both(removed, quiz(start, 9000, 'q', true)).highlights, {}); assert.deepEqual(both(removed, start).exerciseGrades, {});
  assert.equal(both(removed, act(start, 7000, { highlights: { h: { ...h, note: 'new', at: 7000 } } })).highlights.h.note, 'new');
});
test('saves of the previous version: nothing is lost', () => {
  const a = { ...empty, updatedAt: 10, readSections: { a: true, c: false } }, b = { ...empty, updatedAt: 20, readSections: { b: true, c: true } };
  assert.deepEqual(both(a, b).readSections, { a: true, b: true, c: true });
});
test('nothing new: nothing changes', () => {
  const a = quiz(empty, 1000, 'q', true); const m = mergeStates(a, structuredClone(a));
  assert.equal(m.state, a); assert.ok(!m.localChanged && !m.remoteChanged);
  const b = quiz(a, 2000, 'r', true); assert.ok(mergeStates(b, a).remoteChanged && !mergeStates(b, a).localChanged); assert.ok(mergeStates(a, b).localChanged && !mergeStates(a, b).remoteChanged);
});
console.log(`${n} sync tests passed`);
