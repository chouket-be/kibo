import assert from 'node:assert/strict';
import { renderInlineHtml, renderRichHtml } from '../src/components/RichContent';
import { isValidStatePayload } from '../functions/api/sync';
import { signInCheck } from '../src/engine/client';
import { addEngineCourses, engineTerm } from '../src/engine/courses';
import { parsePairs, writeEngineChapter } from '../src/store/catalogEdit';
import { validateImportJson } from '../src/utils/importValidation';
import { SAMPLE, serializeCatalog } from '../src/store/catalog';
import { needsSignIn } from '../src/engine/scan';
import { importEngineProgress } from '../src/engine/progress';
import { learnerRecords } from '../src/engine/records';
import { startScreenOf } from '../src/engine/setup';
import { mergeStates } from '../src/store/merge';
import { DEFAULT_STATE, withDefaults, type StudyPersistedState } from '../src/store/state';
import { TERM_CONFIG } from '../src/term.config';
import type { Chapter, CourseMeta } from '../src/types/course';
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

const state = (patch: Partial<StudyPersistedState> = {}): StudyPersistedState => ({ ...DEFAULT_STATE, ...patch });
const attempt = { score: 1, help: false, mistake: 'none', at: 1000 };
const chapter = (courseId: string): Chapter => ({
  id: 'ch1', courseId, num: 1, title: 'Graphs', sources: [], summary: '', sections: [], glossary: [], flashcards: [], quiz: [], exercises: [],
});
const course = (id: string, date: string, color = 'var(--accent)'): CourseMeta => ({
  id, code: id, title: id, shortTitle: id, professor: '', colorVar: color, softColorVar: color,
  exam: { dateIso: `${date}T09:00:00`, dateLabel: date, timeLabel: '09:00', durationLabel: '2 h', format: 'Written', room: '', conditions: '', weightSummary: '' },
  professorAdviceMarkdown: '', plannedChapters: [{ id: 'ch1', num: 1, title: 'Graphs', sourceLabel: '', description: '' }], chapters: [chapter(id)],
});

test('a course without an exam date does not end the study period', () => {
  const undated = course('cnone', '2027-01-20');
  undated.exam.dateIso = 'TBA';
  const term = engineTerm(TERM_CONFIG, [course('cabc', '2027-01-20'), undated], '2027-01-02', false);
  assert.deepEqual([term.period.start, term.period.end], ['2027-01-02', '2027-01-20']);
  assert.equal(engineTerm(TERM_CONFIG, [undated], '2027-01-02', false), TERM_CONFIG);
});

test('the student is asked to sign in again when a course was left behind', () => {
  assert.equal(needsSignIn({ stage: 'signin', courses: [] }), true);
  assert.equal(needsSignIn({ stage: 'done', courses: [{ stage: 'done' }, { stage: 'signin' }] }), true);
  assert.equal(needsSignIn({ stage: 'done', courses: [{ stage: 'done' }] }), false);
  assert.equal(needsSignIn({ stage: 'scanning', courses: [{ stage: 'signin' }] }), false);
});

test('text coming from a course can neither run a script nor a link', () => {
  const html = renderRichHtml('<img src=x onerror=alert(1)>\n\n[a](javascript:alert(1))\n\n<script>alert(1)</script>');
  assert.doesNotMatch(html, /<img|<script|javascript:/);
  assert.doesNotMatch(renderInlineHtml('[a](javascript:alert(1)) <b onclick=x>'), /javascript:|<b /);
});

test('a student comes back to the setup screen they left', () => {
  assert.equal(startScreenOf('welcome'), 'agent');
  assert.equal(startScreenOf('drive'), 'agent');
  assert.equal(startScreenOf('courses'), 'courses');
  assert.equal(startScreenOf('review'), 'courses');
  assert.equal(startScreenOf('done'), 'done');
});

test('the courses of the engine are added, each with a Tiwi color', () => {
  const list = addEngineCourses([course('mine', '2027-01-10', 'var(--course-1)')], [course('cabc', '2027-01-20')], true);
  assert.deepEqual(list.map((c) => c.id), ['mine', 'cabc']);
  assert.equal(list[1].colorVar, 'var(--course-2)');
  assert.equal(list[1].softColorVar, 'var(--course-2-soft)');
});

test('a course of the student is never replaced by one of the engine', () => {
  const mine = course('same', '2027-01-10', 'var(--course-1)');
  assert.deepEqual(addEngineCourses([mine], [course('same', '2027-01-20')], true), [mine]);
});

test('the sample course gives way to the courses of the engine', () => {
  assert.deepEqual(addEngineCourses([course('sample', '2027-01-10')], [course('cabc', '2027-01-20')], false).map((c) => c.id), ['cabc']);
  assert.deepEqual(addEngineCourses([course('sample', '2027-01-10')], [], false).map((c) => c.id), ['sample']);
});

test('a chapter typed into a course of the engine is shown over it, and nothing else is copied', () => {
  const engine = { ...course('cabc', '2027-01-20', 'var(--course-1)'), chapters: [], plannedChapters: [
    { id: 'ch1', num: 1, title: 'Graphs', sourceLabel: '', description: '' },
    { id: 'ch2', num: 2, title: 'Trees', sourceLabel: '', description: '' },
  ] };
  const sample = { ...SAMPLE, isCustom: false };
  const text = { lessonTitle: 'n', explain: 'e', exerciseTitle: 'x {n}', lesson: 'mine', cards: parsePairs('q :: a').pairs, questions: [], exercises: [], glossary: [] };
  const saved = writeEngineChapter(sample, sample.term, engine, 'ch2', text)!;
  assert.deepEqual([saved.isCustom, saved.term.storageKey, saved.courses.length], [true, sample.term.storageKey, 1]);
  assert.ok(validateImportJson(serializeCatalog(saved), { allowEmptyCourses: true }).ok);
  assert.deepEqual(saved.courses[0].plannedChapters.map((p) => p.id), ['ch2']);

  // The engine writes both chapters later: the student's text stays, and theirs still takes the other
  const later = { ...engine, title: 'Renamed', chapters: [chapter('cabc'), { ...chapter('cabc'), id: 'ch2', num: 2, title: 'From the engine' }] };
  const [shown] = addEngineCourses(saved.courses, [later], true);
  assert.deepEqual([shown.title, shown.chapters.map((c) => [c.id, !!c.handWritten])], ['Renamed', [['ch1', false], ['ch2', true]]]);
  assert.deepEqual(shown.plannedChapters.map((p) => p.id), ['ch1', 'ch2']);

  // Emptied again, the chapter of the engine comes back; a course of the student's own is never written over
  const emptied = writeEngineChapter(saved, sample.term, engine, 'ch2', { ...text, lesson: '', cards: [] })!;
  assert.equal(addEngineCourses(emptied.courses, [later], true)[0].chapters[1].title, 'From the engine');
  assert.equal(writeEngineChapter({ ...saved, courses: [course('cabc', '2027-01-20')] }, sample.term, engine, 'ch2', text), null);
});

test('the period covers the exams of the engine', () => {
  const term = { ...TERM_CONFIG, period: { start: '2027-01-05', end: '2027-01-14', label: 'x' } };
  const own = engineTerm(term, [course('cabc', '2027-01-25')], '2027-01-02', true);
  assert.equal(own.period.start, '2027-01-02');
  assert.equal(own.period.end, '2027-01-25');
  const sample = engineTerm(term, [course('cabc', '2027-01-12')], '2027-01-03', false);
  assert.deepEqual([sample.period.start, sample.period.end], ['2027-01-03', '2027-01-12']);
  assert.equal(engineTerm(term, [], '', true), term);
  const prior = { ...term, appName: 'Kibo', storageKey: 'kibo:session-2026-12-01:v1' };
  const displayed = engineTerm(prior, [], '', true);
  assert.equal(displayed.appName, 'Tiwi');
  assert.equal(displayed.storageKey, prior.storageKey);
  assert.equal(prior.appName, 'Kibo');
  assert.equal(engineTerm({ ...prior, appName: 'My desk' }, [], '', true).appName, 'My desk');
});

test('results of the engine courses come in, and only those', () => {
  const engine = {
    ...state({
      attempts: { 'cabc:ch1:a': attempt },
      readSections: { 'cabc:ch1:s1': true, 'other:ch1:s1': true },
      dayPlans: { '2027-01-02': { frozen: true, slots: [] } },
      updatedAt: 5000,
    }),
    theme: 'dark' as const,
  };
  const local = state({ readSections: { 'mine:ch1:s1': true } });
  const merged = importEngineProgress(local, engine, ['cabc']);
  assert.deepEqual(Object.keys(merged.readSections).sort(), ['cabc:ch1:s1', 'mine:ch1:s1']);
  assert.deepEqual(Object.keys(merged.attempts), ['cabc:ch1:a']);
  assert.deepEqual(merged.dayPlans, {});
  assert.equal(merged.theme, local.theme);
});

test('a fresh start of the engine erases nothing in Tiwi', () => {
  const local = state({ readSections: { 'mine:ch1:s1': true }, updatedAt: 10 });
  const engine = { ...state({ updatedAt: 9000 }), resetAt: 9000 };
  assert.equal(importEngineProgress(local, engine, ['cabc']).readSections['mine:ch1:s1'], true);
});

test('importing twice changes nothing more', () => {
  const engine = state({ attempts: { 'cabc:ch1:a': attempt }, updatedAt: 5000 });
  const once = importEngineProgress(state(), engine, ['cabc']);
  assert.equal(importEngineProgress(once, engine, ['cabc']), once);
  assert.equal(importEngineProgress(once, null, ['cabc']), once);
});

test('corrected exercises are kept, merged and synchronised', () => {
  const a = state({ attempts: { 'c:ch1:a': attempt } });
  assert.deepEqual(withDefaults(a).attempts, a.attempts);
  assert.deepEqual(mergeStates(state(), a).state.attempts, a.attempts);
  assert.equal(isValidStatePayload(a), true);
});

test('the assistant is sent what was done on the chapter, and nothing about the others', () => {
  const ch = { ...chapter('a'), quiz: [{ id: 'q1', type: 'tf' as const, q: 'Q', answer: true, explain: '' }] };
  const miss = { correct: false, attempts: 1, lastAnswered: 1000, missedAt: 1000 };
  const feedback = { date: '2027-01-02', dayFeeling: 10, note: 'private', savedAt: 1, lessons: { [`a:${ch.id}`]: { key: `a:${ch.id}`, courseId: 'a', chapterId: ch.id, chapterTitle: '', score: 30 }, 'b:x': { key: 'b:x', courseId: 'b', chapterId: 'x', chapterTitle: '', score: 90 } } };
  const sent = learnerRecords(ch, state({ quizResults: { [`a:${ch.id}:q1`]: miss, 'b:x:q1': miss }, chapterNotes: { [`a:${ch.id}`]: { text: 'mine', at: 1 } }, dayFeedbacks: { '2027-01-02': feedback } }), 2000);
  assert.deepEqual(Object.keys(sent.state.quizResults!), [`a:${ch.id}:q1`]);
  assert.deepEqual(Object.keys(sent.state.dayFeedbacks!['2027-01-02'].lessons), [`a:${ch.id}`]);
  assert.equal(sent.started, true);
  assert.equal(sent.level, chapterMastery(ch, state({ quizResults: { [`a:${ch.id}:q1`]: miss }, dayFeedbacks: { '2027-01-02': feedback } }), 2000).level);
  assert.doesNotMatch(JSON.stringify(sent), /private|mine|b:x/);
  assert.equal(learnerRecords(ch, state(), 2000).started, false);
});

test('corrected exercises count in the level of a chapter', () => {
  const now = attempt.at + 1000;
  const none = chapterMastery(chapter('c'), state(), now);
  const one = chapterMastery(chapter('c'), state({ attempts: { 'c:ch1:a': attempt } }), now);
  const three = chapterMastery(chapter('c'), state({ attempts: { 'c:ch1:a': attempt, 'c:ch1:b': attempt, 'c:ch1:d': attempt } }), now);
  assert.equal(none.level, 0);
  assert.equal(one.checked, true);
  assert.ok(one.level > 0 && one.level < three.level, `${one.level} then ${three.level}`);
  assert.equal(three.level, 100);
  const helped = chapterMastery(chapter('c'), state({ attempts: { 'c:ch1:a': { ...attempt, help: true } } }), now);
  assert.ok(helped.level < one.level);
});

test('one failed status check does not sign the assistant out', () => {
  const check = signInCheck();
  assert.equal(check('claude', true), true);
  assert.equal(check('claude', false), null);
  assert.equal(check('claude', true), true);
  assert.equal(check('claude', false), null);
  assert.equal(check('gemini', false), null, 'another assistant starts over');
  assert.equal(check('gemini', false), false);
});

console.log(`Engine: ${n} tests passed`);
