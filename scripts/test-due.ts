process.env.TZ = 'Europe/Brussels';
import assert from 'node:assert/strict';
import type { StudyPersistedState } from '../src/store/state';
import type { Chapter } from '../src/types/course';
import { dueDay } from '../src/utils/dueLabel';
import { confirmAt, isErrorDue, nextQuizResult } from '../src/utils/mastery';
import { collectErrors } from '../src/utils/errors';

const at = (s: string) => new Date(s).getTime();
/** Missed, then answered correctly a minute later: open until the confirmation. */
const corrected = (missed: string) => nextQuizResult(nextQuizResult(undefined, false, at(missed)), true, at(missed) + 60_000);

const morning = corrected('2027-01-05T07:00');
assert.equal(confirmAt(morning), at('2027-01-05T19:00'), 'twelve hours after the miss, not at midnight');
assert.equal(dueDay(confirmAt(morning)!, at('2027-01-05T07:05')), 'today');
assert.equal(isErrorDue(morning, at('2027-01-05T18:59')), false);
assert.equal(isErrorDue(morning, at('2027-01-05T19:00')), true, 'the announced hour is the real one');
assert.equal(dueDay(confirmAt(corrected('2027-01-05T20:00'))!, at('2027-01-05T20:05')), 'tomorrow');
assert.equal(dueDay(at('2027-01-08T09:00'), at('2027-01-05T09:00')), 'later', 'a clock ahead on another device');
assert.equal(new Date(confirmAt(corrected('2027-03-27T20:00'))!).getHours(), 9, 'the night the clock goes forward');
assert.equal(confirmAt(nextQuizResult(undefined, false, at('2027-01-05T07:00'))), undefined, 'not corrected: due now');
assert.equal(confirmAt(nextQuizResult(undefined, true, at('2027-01-05T07:00'))), undefined, 'never missed');

const chapter: Chapter = {
  id: 'ch', courseId: 'net', num: 1, title: 'ch', sources: [], summary: '', sections: [], glossary: [],
  flashcards: [], exercises: [],
  quiz: ['early', 'late'].map((id) => ({ id, type: 'tf' as const, q: id, answer: true, explain: '' })),
};
const state = {
  quizResults: { 'net:ch:late': corrected('2027-01-05T09:00'), 'net:ch:early': corrected('2027-01-05T07:00') },
  exerciseGrades: {},
} as unknown as StudyPersistedState;
const errors = collectErrors(state, at('2027-01-05T10:00'), 'all', [chapter]);
assert.equal(errors.waiting, 2);
assert.equal(errors.nextAt, at('2027-01-05T19:00'), 'the first hour among those waiting');
assert.equal(collectErrors(state, at('2027-01-05T22:00'), 'all', [chapter]).nextAt, undefined);
console.log('  ✓ next confirmation time');

const now = at('2027-01-05T10:00');
const graded = (grade: 'failed' | 'help') => collectErrors(
  { quizResults: {}, exerciseGrades: { 'net:ch:x': { grade, at: now } } } as unknown as StudyPersistedState,
  now, 'all', [{ ...chapter, quiz: [], exercises: [{ id: 'x', title: 'x', source: '', difficulty: 'easy', statement: '', hints: [], solution: '' }] }],
).exercises.length;
assert.equal(graded('failed'), 1, 'a failed exercise is listed at once');
assert.equal(graded('help'), 0, 'one done with help waits');
