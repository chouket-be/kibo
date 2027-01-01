import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { assistantFor } from '../src/assistant/context';
import { AssistedMock } from '../src/exercises/AssistedMock';
import { sessionProgress } from '../src/session/progress';
import { planSession, stepAfter, stepDone, stepShown, stillThere } from '../src/session/steps';
import { mockSecondsLeft } from '../src/session/timedMock';
import { CourseProvider } from '../src/store/courseStore';
import { DEFAULT_STATE, type StudyPersistedState } from '../src/store/state';
import { StudyProvider } from '../src/store/useStudyStore';
import type { Chapter, CourseMeta } from '../src/types/course';
import { parseHash, routeToHash } from '../src/utils/router';
import { examInProgress } from '../src/utils/examInProgress';
import { computeNextSm2, deckCounts } from '../src/utils/sm2';
import { chapterMastery } from '../src/utils/mastery';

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

test('one rated card leaves the session partial until every remaining step is worked', () => {
  const session = {
    startedAt: now, read: [],
    steps: [{ id: 'cards' as const, items: ['f1'] }, { id: 'quiz' as const, items: ['q1'] }],
  };
  const reviewed = { 'c:ch1:f1': computeNextSm2(undefined, 3, now) };
  assert.equal(sessionProgress(session, chapter, state()).status, 'started');
  const partial = sessionProgress(session, chapter, state({ sm2Cards: reviewed }));
  assert.equal(partial.status, 'partial');
  assert.equal(partial.next?.id, 'quiz');
  // A wrong answer was still worked on; success is reported separately.
  assert.equal(sessionProgress(session, chapter, state({
    sm2Cards: reviewed,
    quizResults: { 'c:ch1:q1': { correct: false, attempts: 1, lastAnswered: now } },
  })).status, 'complete');
});

test('passing a step without doing it cannot validate an all-skipped session', () => {
  const session = { startedAt: now, read: [], steps: [{ id: 'quiz' as const, items: ['q1'] }], passed: ['quiz'] };
  const progress = sessionProgress(session, chapter, state());
  assert.equal(progress.status, 'started');
  assert.equal(progress.next?.id, 'quiz');
});

test('opening a talk registers activity but does not complete it', () => {
  const session = { startedAt: now, read: [], steps: [{ id: 'oral' as const, items: [] }] };
  assert.equal(sessionProgress(session, chapter, state()).status, 'started');
  assert.equal(sessionProgress({ ...session, talks: { oral: 'opened' } }, chapter, state()).status, 'partial');
  assert.equal(sessionProgress({ ...session, talks: { oral: 'done' } }, chapter, state()).status, 'complete');
});

test('forgetting early lowers mastery and starts just one ten-minute relearning window', () => {
  const learned = { reps: 3, interval: 10, ease: 2.5, lapses: 0, lastReviewed: now - 8 * 86_400_000, due: now + 2 * 86_400_000 };
  const missed = computeNextSm2(learned, 1, now);
  const level = (card: typeof learned) => chapterMastery(chapter, state({ sm2Cards: { 'c:ch1:f1': card } }), now).level;
  assert.ok(level(missed) < level(learned));
  assert.equal(missed.reps, 0);
  assert.equal(missed.due, now + 600_000);
  assert.deepEqual(computeNextSm2(missed, 1, now + 10_000), { ...missed, lastReviewed: now + 10_000 });
});
test('three immediate successes do not advance the schedule but a later due lapse does', () => {
  const first = computeNextSm2(undefined, 3, now);
  const second = computeNextSm2(first, 3, now);
  const third = computeNextSm2(second, 4, now);
  assert.deepEqual(third, { interval: 1, ease: 2.5, reps: 1, lapses: 0, due: now + 86_400_000, lastReviewed: now });
  const practice = computeNextSm2(third, 3, now + 60_000);
  assert.deepEqual(practice, { ...third, lastReviewed: now + 60_000 });
  const lapse = computeNextSm2(practice, 1, now + 86_400_000);
  assert.deepEqual(lapse, { interval: 0, ease: 2.3, reps: 0, lapses: 1, due: now + 87_000_000, lastReviewed: now + 86_400_000 });
});

test('a timed mock counts down to its original deadline, not the current course duration', () => {
  const mock = { since: now, endsAt: now + 30 * 60_000 };
  assert.equal(mockSecondsLeft(mock, 120, mock.endsAt - 1), 1);
  assert.equal(mockSecondsLeft(mock, 120, mock.endsAt), 0);
  assert.equal(mockSecondsLeft(mock, 120, mock.endsAt + 60_000), 0);
  assert.equal(mockSecondsLeft({ since: now }, 30, mock.endsAt), 0);
});

test('reopening an expired mock shows the saved copy without an editor and still offers marking', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  const course: CourseMeta = {
    id: 'c', code: 'C', title: 'Synthetic course', shortTitle: 'Course', professor: '',
    colorVar: '', softColorVar: '', chapters: [chapter], professorAdviceMarkdown: '', plannedChapters: [],
    exam: { dateIso: '', dateLabel: '', timeLabel: '', durationLabel: '1h', format: 'Written', room: '', conditions: '', weightSummary: '' },
  };
  examInProgress('assisted', course.id, storage).save({
    since: now - 30 * 60_000, endsAt: now,
    questions: [{ id: 'q1', courseId: 'c', chapterId: 'ch1', kind: 'explanation', question: 'Explain graphs.', points: 2, hints: [] }],
    drafts: { q1: { text: 'My saved draft', pages: [], unread: 1 } }, answers: {}, sheets: {}, visited: [0], at: 0,
  });

  const globals = { localStorage: storage, window: {} };
  const originals = Object.keys(globals).map((key) => ({ key, descriptor: Object.getOwnPropertyDescriptor(globalThis, key) }));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
  const previousNow = Date.now;
  try {
    const exam = createElement(CourseProvider, {
      children: createElement(StudyProvider, { children: createElement(AssistedMock, { course }) }),
    });
    Date.now = () => now - 1;
    assert.match(renderToStaticMarkup(exam), /<textarea/);
    Date.now = () => now;
    const html = renderToStaticMarkup(exam);
    assert.match(html, /My saved draft/);
    assert.match(html, /<button[^>]*>Finish and mark[^<]*<\/button>/i);
    assert.doesNotMatch(html, /<textarea|<input/);
  } finally {
    Date.now = previousNow;
    for (const { key, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('deck totals survive a reload and count each reviewed card once per local day', () => {
  const midnight = new Date(2027, 2, 28).getTime();
  const next = new Date(2027, 2, 29).getTime();
  const cards = ['a', 'b', 'c'].map((key) => ({ key }));
  const saved = JSON.parse(JSON.stringify({
    a: computeNextSm2(undefined, 3, midnight - 1),
    b: computeNextSm2(computeNextSm2(undefined, 3, midnight), 1, midnight + 1),
    other: computeNextSm2(undefined, 2, midnight),
  }));
  assert.deepEqual(deckCounts(cards, saved, midnight + 2), { due: 0, unseen: 1, rated: 1 });
  assert.equal(deckCounts(cards, saved, next - 1).rated, 1);
  assert.equal(deckCounts(cards, saved, next).rated, 0);
});

test('what was set aside during a session leaves it, so its step can still be done', () => {
  const steps: Parameters<typeof stillThere>[0] = [
    { id: 'exercises', items: [] },
    { id: 'cards', items: ['f1', 'gone'] },
    { id: 'quiz', items: ['gone'] },
    { id: 'recall', items: [] },
  ];
  assert.deepEqual(stillThere(steps, chapter), [
    { id: 'exercises', items: [] },
    { id: 'cards', items: ['f1'] },
    { id: 'recall', items: [] },
  ]);
});

test('the step emptied under the student gives way to the next one, not the first', () => {
  const all: Parameters<typeof stillThere>[0] = [{ id: 'cards', items: ['f1'] }, { id: 'quiz', items: ['gone'] }, { id: 'recall', items: [] }];
  const left = stillThere(all, chapter);
  assert.equal(stepShown(all, left, 'quiz')?.id, 'recall');
  assert.equal(stepShown(all, left, undefined)?.id, 'cards');
  assert.equal(stepShown(all.slice(1, 2), [], 'quiz'), undefined);
  // The agent can still write exercises once those of the chapter are all set aside
  assert.deepEqual(stillThere([{ id: 'exercises', items: ['gone'] }], chapter, true), [{ id: 'exercises', items: [] }]);
});

test('the courses and the profile have their own address', () => {
  for (const name of ['courses', 'profile'] as const) assert.deepEqual(parseHash(routeToHash({ name })), { name });
});

const at = (patch: Partial<StudyPersistedState>, purpose: Parameters<typeof planSession>[1], ch = chapter, assistant = false) =>
  planSession(ch, purpose, state(patch), now, assistant);
const items = (steps: { id: string; items: string[] }[], id: string) => steps.find((s) => s.id === id)?.items;
const DAY = 86_400_000;
const section = (id: string, exerciseIds: string[] = []) => ({ id, title: id, markdown: 'x', exerciseIds, questionIds: [`q-${id}`] });
const question = (id: string) => ({ id, type: 'tf' as const, q: 'q', answer: true, explain: '' });
const exercise = (id: string) => ({ id, title: id, source: 's', difficulty: 'easy' as const, statement: 'x', hints: [], solution: 'y' });
const big: Chapter = {
  ...chapter,
  sections: ['a', 'b', 'c', 'd', 'e'].map((id) => section(id, id === 'c' ? ['x5'] : [])),
  quiz: ['a', 'b', 'c', 'd', 'e'].flatMap((id) => [question(`q-${id}`)]).concat(['6', '7', '8'].map(question)),
  exercises: ['x1', 'x2', 'x3', 'x4', 'x5'].map(exercise),
  flashcards: Array.from({ length: 25 }, (_, i) => ({ id: `f${i}`, q: 'q', a: 'a' })),
};
const miss = { correct: false, attempts: 1, lastAnswered: now - DAY, missedAt: now - DAY };
const failed = { grade: 'failed' as const, at: now - DAY };
const card = (due: number) => ({ interval: 1, ease: 2.5, reps: 1, lapses: 0, due, lastReviewed: now - DAY });

test('a session to reinforce holds the failed work, the missed questions, the weak sections and the due cards', () => {
  const steps = at({
    exerciseGrades: { 'c:ch1:x2': { grade: 'help', at: now - DAY }, 'c:ch1:x5': failed, 'c:ch1:x1': { grade: 'alone', at: now - DAY } },
    quizResults: { 'c:ch1:q-b': miss, 'c:ch1:q-d': miss, 'c:ch1:q-a': { correct: true, attempts: 1, lastAnswered: now - DAY } },
    sm2Cards: { 'c:ch1:f1': card(now - 1), 'c:ch1:f2': card(now + DAY) },
  }, 'reinforce', big);
  assert.deepEqual(ids(steps), ['exercises', 'quiz', 'summary', 'cards']);
  assert.deepEqual(items(steps, 'exercises'), ['x5', 'x2']);
  assert.deepEqual(items(steps, 'quiz'), ['q-b', 'q-d']);
  assert.deepEqual(items(steps, 'summary'), ['b', 'c', 'd']);
  assert.deepEqual(items(steps, 'cards'), ['f1']);
});

test('a session to learn reads the unread sections and stays short', () => {
  const steps = at({ readSections: { 'c:ch1:a': true } }, 'learn', big);
  assert.deepEqual(ids(steps), ['summary', 'exercises', 'cards', 'quiz']);
  assert.deepEqual(items(steps, 'summary'), ['b', 'c', 'd', 'e']);
  assert.equal(items(steps, 'exercises')?.length, 3);
  assert.equal(items(steps, 'cards')?.length, 20);
  assert.equal(items(steps, 'quiz')?.length, 5);
});

test('missed questions come first, then those never answered; every missed one is asked, up to ten', () => {
  const some = at({ quizResults: { 'c:ch1:8': miss, 'c:ch1:q-a': { correct: true, attempts: 1, lastAnswered: now - DAY } } }, 'practice', big);
  assert.deepEqual(items(some, 'quiz'), ['8', 'q-b', 'q-c', 'q-d', 'q-e']);
  const all = at({ quizResults: Object.fromEntries(big.quiz.map((q) => [`c:ch1:${q.id}`, miss])) }, 'practice', big);
  assert.equal(items(all, 'quiz')?.length, 8);
});

test('an empty step is not shown; with nothing at all, every section is offered', () => {
  const bare = { ...chapter, exercises: [], flashcards: [] };
  assert.deepEqual(ids(at({}, 'practice', bare)), ['quiz']);
  assert.deepEqual(at({}, 'exam-warmup', bare), [{ id: 'summary', items: ['s1'] }]);
});

test('with an assistant there are always exercises, and it listens to a recall or examines', () => {
  const bare = { ...chapter, exercises: [] };
  assert.deepEqual(ids(at({}, 'learn', bare, true)), ['summary', 'exercises', 'cards', 'recall', 'quiz']);
  assert.deepEqual(ids(at({}, 'oral-prep', bare, true)), ['cards', 'oral']);
});

test('a step is ticked once all it holds was worked on since the start', () => {
  const step = { id: 'quiz' as const, items: ['q-a', 'q-b'] };
  const answered = (atMs: number) => ({ correct: true, attempts: 1, lastAnswered: atMs });
  const since = now - 1000;
  assert.equal(stepDone(step, big, state({ quizResults: { 'c:ch1:q-a': answered(now), 'c:ch1:q-b': answered(now - DAY) } }), since, []), false);
  assert.equal(stepDone(step, big, state({ quizResults: { 'c:ch1:q-a': answered(now), 'c:ch1:q-b': answered(now) } }), since, []), true);
  assert.equal(stepDone({ id: 'summary', items: ['a'] }, big, state(), since, ['a']), true);
});

test('after a step comes the next one of the plan; after the last one, nothing', () => {
  const steps = at({}, 'learn', chapter);
  assert.equal(stepAfter(steps, 'summary')?.id, 'exercises');
  assert.equal(stepAfter(steps, 'quiz'), undefined);
});

test('a work session has its own address', () => {
  const base = { name: 'work', courseId: 'c', chapterId: 'ch1', purpose: 'reinforce' } as const;
  for (const route of [base, { ...base, step: 'quiz' as const }, { ...base, step: 'done' as const, date: '2027-01-05' }])
    assert.deepEqual(parseHash(routeToHash(route), new Set(['c'])), route);
  assert.equal(parseHash('#/course/c/ch1/session/nothing', new Set(['c'])).name, 'chapter');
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

test('on the desktop it reads a course of the student\u2019s own too, with the exercise on screen', () => {
  const on = assistantFor(chapterRoute('exercises'), { engine: false, desktop: true, title: 'Graphs', exercise: { id: 'e1', marked: false } });
  assert.deepEqual(on, { mode: 'hints-only', ref: { courseId: 'c', chapterId: 'ch1' }, own: true, exerciseId: 'e1' });
  assert.equal(assistantFor(chapterRoute('study'), { engine: false, desktop: false, title: 'Graphs' })?.ref, undefined);
});

test('in a session the assistant listens to a recall, or examines', () => {
  assert.equal(assistantFor(chapterRoute('study'), { engine: true, step: 'recall' })?.mode, 'recall');
  assert.equal(assistantFor(chapterRoute('study'), { engine: true, step: 'oral' })?.mode, 'oral');
  assert.equal(assistantFor(chapterRoute('study'), { engine: false, step: 'oral' })?.mode, 'coach');
});

test('once the exercise is marked the assistant explains, and it keeps knowing which one', () => {
  const open = assistantFor(chapterRoute('exercises'), { engine: true, exercise: { id: 'x1', marked: false } });
  assert.deepEqual([open?.mode, open?.exerciseId], ['hints-only', 'x1']);
  const marked = assistantFor(chapterRoute('exercises'), { engine: true, exercise: { id: 'x1', marked: true } });
  assert.deepEqual([marked?.mode, marked?.exerciseId], ['coach', 'x1']);
  assert.equal(assistantFor(chapterRoute('study'), { engine: true, exercise: { id: 'x1', marked: false } })?.exerciseId, undefined);
});

test('on the work page the assistant behaves as in the chapter', () => {
  const work = (step?: 'exercises' | 'recall') => ({ name: 'work', courseId: 'c', chapterId: 'ch1', purpose: 'learn', ...(step ? { step } : {}) }) as const;
  assert.equal(assistantFor(work(), { engine: true })?.mode, 'coach');
  assert.equal(assistantFor(work('exercises'), { engine: true })?.mode, 'hints-only');
  assert.equal(assistantFor(work('recall'), { engine: true })?.mode, 'recall');
  assert.deepEqual(assistantFor(work('recall'), { engine: true })?.ref, { courseId: 'c', chapterId: 'ch1' });
});

console.log(`Session: ${n} tests passed`);
