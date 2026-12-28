import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { cardKey } from '../src/store/state';
import { collectDueCardKeys, collectNewCardKeys, computeChapterStats, computeCourseStats } from '../src/store/stats';
import type { CourseMeta, ExamInfo } from '../src/types/course';
import { activeCourses, isExamPast, isSessionOver, nextExam } from '../src/utils/examStatus';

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

const sample = COURSES[0];
const course = (id: string, over: Partial<ExamInfo> = {}): CourseMeta => ({
  ...sample, id,
  exam: { ...sample.exam, examDay: undefined, dateIso: '2027-01-14T09:00:00+01:00', timeLabel: '09:00 – 11:00', ...over },
  chapters: sample.chapters.map((ch) => ({ ...ch, courseId: id })),
});
const at = (date: string, time = '12:00') => new Date(`${date}T${time}:00`);
const tba = (id = 'tba') => course(id, { dateIso: 'TBA', timeLabel: 'TBA' });
const period = { start: '2027-01-01', end: '2027-01-20' };

test('an exam of an earlier day is past, a later one is not', () => {
  assert.equal(isExamPast(course('a'), at('2027-01-15', '00:00')), true);
  assert.equal(isExamPast(course('a'), at('2027-01-13', '23:59')), false);
});

test('on the day, past once the end time has passed', () => {
  assert.equal(isExamPast(course('a'), at('2027-01-14', '10:59')), false);
  assert.equal(isExamPast(course('a'), at('2027-01-14', '11:00')), true);
});

test('one written time ends after the usual length of the format', () => {
  const c = course('a', { timeLabel: '14:00', format: 'Oral' });
  assert.equal(isExamPast(c, at('2027-01-14', '14:19')), false);
  assert.equal(isExamPast(c, at('2027-01-14', '14:20')), true);
});

test('a welcome time before the exam does not end it early', () => {
  const c = course('a', { timeLabel: '08:30 accueil, 09:00 – 12:00' });
  assert.equal(isExamPast(c, at('2027-01-14', '09:00')), false);
  assert.equal(isExamPast(c, at('2027-01-14', '12:00')), true);
});

test('an end written before the start is ignored until the next day', () => {
  const c = course('a', { examDay: { timeStart: '14:00', timeEnd: '09:00' } as ExamInfo['examDay'] });
  assert.equal(isExamPast(c, at('2027-01-14', '15:00')), false);
  assert.equal(isExamPast(c, at('2027-01-15', '00:00')), true);
});

test('explicit exam day slot wins over the label', () => {
  const c = course('a', { examDay: { timeStart: '15:00', timeEnd: '17:00' } });
  assert.equal(isExamPast(c, at('2027-01-14', '12:00')), false);
  assert.equal(isExamPast(c, at('2027-01-14', '17:00')), true);
});

test('without a readable time, past from the next day', () => {
  const c = course('a', { dateIso: '2027-01-14T00:00:00', timeLabel: 'TBA' });
  assert.equal(isExamPast(c, at('2027-01-14', '23:59')), false);
  assert.equal(isExamPast(c, at('2027-01-15', '00:00')), true);
});

test('TBA and invalid dates are never past', () => {
  assert.equal(isExamPast(tba(), at('2030-01-01')), false);
  assert.equal(isExamPast(course('a', { dateIso: '' }), at('2030-01-01')), false);
  assert.equal(isExamPast(course('a', { dateIso: '2027-99-99' }), at('2030-01-01')), false);
  assert.equal(isExamPast(course('a', { dateIso: 'January' }), at('2030-01-01')), false);
});

test('a retake with a new date brings the course back', () => {
  const now = at('2027-02-01');
  assert.equal(isExamPast(course('a'), now), true);
  assert.equal(isExamPast(course('a', { dateIso: '2027-08-20T09:00:00' }), now), false);
});

test('due and new cards are counted apart', () => {
  const base = sample.chapters[0];
  const chapter = { ...base, flashcards: ['x', 'y', 'z'].map((id) => ({ ...base.flashcards[0], id })) };
  const [a, b] = chapter.flashcards.map((c) => cardKey(chapter.courseId, chapter.id, c.id));
  const now = +at('2027-01-10');
  const sm2 = (due: number) => ({ interval: 1, ease: 2.5, reps: 1, lapses: 0, due, lastReviewed: 0 });
  const state = { readSections: {}, quizResults: {}, exercisesDone: {}, sm2Cards: { [a]: sm2(now - 1), [b]: sm2(now + 1) } };
  const stats = computeChapterStats(chapter, state, now);
  const total = chapter.flashcards.length;
  assert.deepEqual([stats.cardsDue, stats.cardsNew, stats.cardsSeen], [1, total - 2, 2]);
  assert.deepEqual(collectDueCardKeys([chapter], state.sm2Cards, now), [a]);
  assert.equal(collectNewCardKeys([chapter], state.sm2Cards).length, total - 2);
  const whole = computeCourseStats({ ...sample, chapters: [chapter] }, state, now);
  assert.deepEqual([whole.cardsDue, whole.cardsNew], [1, total - 2]);
});

test('a course with a past exam leaves the global counts', () => {
  const courses = [course('old'), course('next', { dateIso: '2027-01-18T09:00:00' }), tba()];
  const active = activeCourses(courses, at('2027-01-15'));
  assert.deepEqual(active.map((c) => c.id), ['next', 'tba']);
  const keys = collectNewCardKeys(active.flatMap((c) => c.chapters), {});
  assert.ok(keys.length > 0 && !keys.some((k) => k.startsWith('old:')));
});

test('session over after the period', () => {
  const courses = [course('a', { dateIso: '2027-01-25T09:00:00' })];
  assert.equal(isSessionOver(courses, period, at('2027-01-20', '23:59')), false);
  assert.equal(isSessionOver(courses, period, at('2027-01-21', '00:00')), true);
});

test('session over when every exam is past, not while one is undated', () => {
  assert.equal(isSessionOver([course('a')], period, at('2027-01-15')), true);
  assert.equal(isSessionOver([course('a'), tba()], period, at('2027-01-15')), false);
  assert.equal(isSessionOver([tba(), tba('b')], period, at('2027-01-20')), false);
  assert.equal(isSessionOver([tba()], period, at('2027-01-21')), true);
});

test('without a course only the period ends the session', () => {
  assert.equal(isSessionOver([], period, at('2027-01-10')), false);
  assert.equal(isSessionOver([], period, at('2027-01-21')), true);
  assert.equal(nextExam([], at('2027-01-10')), undefined);
});

test('the next exam is the nearest dated one that is not past', () => {
  const courses = [
    tba(), course('later', { dateIso: '2027-02-02T09:00:00' }),
    course('pm', { dateIso: '2027-01-28', timeLabel: '14:00' }), course('am', { dateIso: '2027-01-28', timeLabel: '08:30' }),
    course('old'),
  ];
  assert.equal(nextExam(courses, at('2027-01-21'))?.id, 'am');
  assert.equal(nextExam([tba(), course('old')], at('2027-01-21')), undefined);
});

console.log(`exam status: ${n} tests passed`);
