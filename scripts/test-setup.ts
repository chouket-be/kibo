import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERM_CONFIG, type BusyEvent, type PersonalScheduleConfig, type TermConfig } from '../src/term.config';
import { readWorkspace, SAMPLE, serializeCatalog, type Catalog } from '../src/store/catalog';
import { applyProfile, DEFAULT_PROFILE, type StudentProfile } from '../src/store/profile';
import { applySetup, draftOfTerm, loadDraft, newDraft, opensSetup, periodError, saveDraft, type SetupDraft } from '../src/store/setup';
import type { CourseMeta } from '../src/types/course';
import { validateImportJson } from '../src/utils/importValidation';
import { computePersonalDay, enumerateDates } from '../src/utils/scheduleEngine';
import { campusesOf, courseNames, readTimetable, weeklyCount, withoutRooms } from '../src/utils/timetable';
import { applySetupAnswer } from '../src/store/catalogEdit';
import { buildPlan } from '../src/utils/planner';
import { setupMessage } from '../src/utils/setupMessage';
import { setupWeek } from '../src/utils/setupWeek';

const store = new Map<string, string>();
let full = false;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, text: string) => {
      if (full) throw new Error('QuotaExceededError');
      store.set(key, text);
    },
    removeItem: (key: string) => void store.delete(key),
  },
});

let n = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    n++;
  } catch (err) {
    console.error('FAIL', name, (err as Error).message.slice(0, 400));
    process.exitCode = 1;
  }
};

const TODAY = '2027-01-20';
const LECTURE: BusyEvent = { day: 1, start: '09:00', end: '11:00', title: 'Algorithmique', location: 'campus', campus: 'Solbosch' };
const on = (day: string): BusyEvent => ({ day, start: '14:00', end: '16:00', title: `Labo ${day}`, location: 'campus', campus: 'Solbosch' });
const FOOTBALL: BusyEvent = { day: 3, start: '18:00', end: '20:00', title: 'Football', location: 'other' };
const TENNIS: BusyEvent = { ...FOOTBALL, day: 4, title: 'Tennis' };
const PROFILE: StudentProfile = { ...DEFAULT_PROFILE, updatedAt: 5, studies: 'Droit', year: '2', commuteMin: 20, regular: [FOOTBALL] };
const DRAFT: SetupDraft = {
  ...newDraft(TODAY, PROFILE), step: 4, period: { start: '2027-02-01', end: '2027-06-30' },
  classes: [LECTURE, on('2027-01-28'), on('2027-02-04'), on('2027-07-02')],
};
const course = (id: string): CourseMeta => ({
  id, code: id.toUpperCase(), title: `Cours ${id}`, shortTitle: '', professor: 'TBA', colorVar: 'var(--course-1)', softColorVar: 'var(--course-1-soft)',
  exam: { dateIso: 'TBA', dateLabel: 'TBA', timeLabel: 'TBA', durationLabel: 'TBA', format: 'Written', room: 'TBA', conditions: '', weightSummary: '' },
  professorAdviceMarkdown: '', plannedChapters: [], chapters: [],
});
const titles = (term: TermConfig) => term.personalSchedule!.busyEvents.map((e) => e.title);
const fixture = JSON.parse(readFileSync(new URL('./fixtures/personal-days.json', import.meta.url), 'utf8')) as { schedules: PersonalScheduleConfig[]; results: unknown[] };
const DAYS = enumerateDates('2027-02-01', '2027-02-14');

/* ---- The draft ---- */
test('a saved draft comes back the same', () => {
  assert.equal(saveDraft(DRAFT), true);
  assert.deepEqual(loadDraft(), DRAFT);
  saveDraft(null);
  assert.equal(loadDraft(), null);
});
test('nothing usable gives no draft, a refused save says so', () => {
  for (const text of ['{broken', 'null', '[]', '{"version":2}', '{"version":1}']) {
    store.set('kibo:setup:v1', text);
    assert.equal(loadDraft(), null, text);
  }
  store.set('kibo:setup:v1', JSON.stringify({ ...DRAFT, step: 12, classes: [LECTURE, { day: 9 }, null], helper: 'x' }));
  assert.deepEqual(loadDraft(), { ...DRAFT, step: 1, classes: [LECTURE], helper: 'assistant' });
  store.clear();
  full = true;
  assert.equal(saveDraft(DRAFT), false);
  full = false;
});
test('a new draft proposes the end of the present term', () => {
  const end = (today: string) => newDraft(today, null).period.end;
  assert.deepEqual(['2026-12-29', '2027-01-20', '2027-06-25', '2027-07-01', '2027-09-05', '2027-09-15'].map(end),
    ['2027-01-31', '2027-06-30', '2027-09-10', '2027-09-10', '2028-01-31', '2028-01-31']);
  const draft = newDraft(TODAY, PROFILE);
  assert.deepEqual([draft.step, draft.first, draft.putOff, draft.period.start, draft.helper], [1, true, false, TODAY, 'assistant']);
  assert.deepEqual(draft.profile, PROFILE);
  assert.deepEqual(newDraft(TODAY, null).profile, DEFAULT_PROFILE);
});
test('wrong dates are named', () => {
  const error = (start: string, end: string) => periodError({ start, end }, TODAY);
  assert.equal(error('2027-02-01', '2027-06-30'), null);
  assert.equal(error('2027-02-01', '2027-02-01'), null);
  assert.equal(error('2027-06-30', '2027-02-01'), 'order');
  assert.equal(error('', '2027-02-01'), 'order');
  assert.equal(error('2026-09-01', '2027-01-19'), 'past');
  assert.equal(error('2027-02-01', '2028-03-01'), 'long');
});

/* ---- From the draft to the term ---- */
test('from the sample, the answers make a term of the student\'s own', () => {
  const made = applySetup(SAMPLE, DRAFT, TODAY, 'fr');
  assert.equal(made.isCustom, true);
  assert.deepEqual(made.courses, []);
  assert.notEqual(made.term.storageKey, TERM_CONFIG.storageKey);
  assert.equal(made.term.sessionTitle, 'Février à juin 2027');
  assert.deepEqual([made.term.period.start, made.term.period.end], ['2027-02-01', '2027-06-30']);
  assert.deepEqual(titles(made.term), ['Algorithmique', 'Labo 2027-02-04', 'Football']);
  assert.equal(made.term.personalSchedule!.commuteMin, 20);
  assert.ok(validateImportJson(serializeCatalog(made), { allowEmptyCourses: true }).ok);
  const title = (start: string, end: string, lang: 'en' | 'fr') => applySetup(SAMPLE, { ...DRAFT, period: { start, end } }, TODAY, lang).term.sessionTitle;
  assert.equal(title('2026-12-29', '2027-01-31', 'fr'), 'Décembre 2026 à janvier 2027');
  assert.equal(title('2027-02-01', '2027-02-20', 'en'), 'February 2027');
});
test('events outside the term wait in the draft', () => {
  const longer = { ...DRAFT, period: { start: '2027-01-25', end: '2027-07-10' } };
  assert.equal(titles(applySetup(applySetup(SAMPLE, DRAFT, TODAY, 'fr'), longer, TODAY, 'fr').term).filter((t) => t.startsWith('Labo')).length, 3);
});
test('a student who has courses keeps them, and their days', () => {
  const ps = fixture.schedules[0];
  const mine: Catalog = { isCustom: true, courses: [course('a')], term: { ...TERM_CONFIG, storageKey: 'mine', sessionTitle: 'Blocus', period: { start: '2027-02-01', end: '2027-02-14', label: 'x' }, chapterWeights: { a: { c: 2 } }, personalSchedule: ps } };
  const before = JSON.stringify(mine);
  const draft = draftOfTerm(mine.term, null, 7);
  assert.equal(draft.first, false);
  const { term, courses } = applySetup(mine, draft, TODAY, 'en');
  assert.equal(JSON.stringify(mine), before);
  assert.equal(courses, mine.courses);
  assert.deepEqual([term.storageKey, term.sessionTitle, term.period, term.chapterWeights], ['mine', 'Blocus', mine.term.period, mine.term.chapterWeights]);
  const days = DAYS.map((d) => (['normal', 'light', 'rest'] as const).map((m) => computePersonalDay(d, m, term.personalSchedule!)));
  assert.deepEqual(JSON.parse(JSON.stringify(days)), fixture.results[0]);
});
test('opened again, activities are not taken for classes', () => {
  const made = applySetup(SAMPLE, DRAFT, TODAY, 'fr');
  for (const profile of [PROFILE, null]) {
    const again = draftOfTerm(made.term, profile, 7);
    assert.deepEqual(again.classes.map((e) => e.title), ['Algorithmique', 'Labo 2027-02-04']);
    assert.deepEqual(again.profile.regular, [FOOTBALL]);
  }
});

/* ---- What the profile put in the term ---- */
test('the term remembers it through a save', () => {
  const made = applySetup(SAMPLE, DRAFT, TODAY, 'fr');
  assert.deepEqual(made.term.fromProfile!.regular, [FOOTBALL]);
  assert.deepEqual(readWorkspace(serializeCatalog(made)).catalog!.term.fromProfile, made.term.fromProfile);
  const damaged = validateImportJson(JSON.stringify({ kind: 'term-bundle', term: { fromProfile: 'x' }, courses: [] }), { allowEmptyCourses: true });
  assert.ok(damaged.ok && damaged.bundle.kind === 'term-bundle' && !damaged.bundle.term?.fromProfile);
});
test('a sport given up leaves, whatever profile came in between', () => {
  const term = applySetup(SAMPLE, DRAFT, TODAY, 'fr').term;
  const tennis = applyProfile(term, { ...PROFILE, regular: [TENNIS] }, 'fr');
  assert.deepEqual(titles(tennis), ['Algorithmique', 'Labo 2027-02-04', 'Tennis']);
  assert.deepEqual(titles(applyProfile(tennis, { ...PROFILE, regular: [] }, 'fr')), ['Algorithmique', 'Labo 2027-02-04']);
});
test('meals never double and keep their names', () => {
  const at = (lunch: [string, string]) => ({ ...PROFILE, meals: { lunch, dinner: null } });
  const early = applyProfile(applyProfile(TERM_CONFIG, at(['10:45', '11:00']), 'fr'), at(['10:45', '11:00']), 'fr');
  assert.deepEqual(early.personalSchedule!.meals!.map((m) => m.start), ['10:45']);
  assert.deepEqual(applyProfile(early, at(['12:30', '13:30']), 'fr').personalSchedule!.meals!.map((m) => m.start), ['12:30']);
  const snack = { start: '17:00', end: '17:20', title: 'Goûter' };
  const dinner = { start: '19:00', end: '20:00', title: 'Dîner' };
  const term: TermConfig = { ...TERM_CONFIG, personalSchedule: { commuteMin: 0, dayStart: '08:00', dayEnd: '22:00', busyEvents: [], meals: [snack, dinner] } };
  assert.deepEqual(applyProfile(term, draftOfTerm(term, null, 1).profile, 'fr').personalSchedule!.meals, [snack, dinner]);
});

/* ---- When it opens ---- */
test('the setup opens by itself only for a student who starts', () => {
  const opens = (o: Partial<Parameters<typeof opensSetup>[0]>) => opensSetup({ draft: null, isCustom: false, hasErrors: false, desktop: false, ...o });
  assert.equal(opens({}), true);
  assert.equal(opens({ draft: DRAFT }), true);
  assert.equal(opens({ draft: DRAFT, isCustom: true }), true, 'left on screen 5');
  assert.equal(opens({ draft: { ...DRAFT, putOff: true } }), false);
  assert.equal(opens({ isCustom: true }), false);
  assert.equal(opens({ draft: { ...DRAFT, first: false }, isCustom: true }), false);
  assert.equal(opens({ desktop: true }), false);
  assert.equal(opens({ hasErrors: true }), false);
});

/* ---- What the timetable says ---- */
const ics = (events: string[]) => ['BEGIN:VCALENDAR', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e.split('|'), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const cls = (title: string, campus?: string, day: number | string = 1, end = '11:00'): BusyEvent => ({ day, start: '09:00', end, title, location: 'campus', ...(campus ? { campus } : {}) });

test('a calendar is read over a wide window', () => {
  const read = readTimetable(ics([
    'UID:1|DTSTART:20270208T090000|DTEND:20270208T110000|SUMMARY:Algorithmique|LOCATION:Solbosch - A101|RRULE:FREQ=WEEKLY;UNTIL=20270223T000000',
    'UID:2|DTSTART:20260101T090000|DTEND:20260101T110000|SUMMARY:Trop vieux',
  ]), TODAY);
  assert.ok('classes' in read);
  assert.deepEqual(read.classes.map((e) => [e.day, e.campus]), [['2027-02-08', 'Solbosch'], ['2027-02-15', 'Solbosch'], ['2027-02-22', 'Solbosch']]);
  assert.deepEqual(readTimetable('PK bonjour', TODAY), { error: 'not-ics' });
  assert.deepEqual(readTimetable(ics(['UID:3|DTSTART;VALUE=DATE:20270208|SUMMARY:Congé']), TODAY), { error: 'empty' });
});
test('rooms are not campuses', () => {
  assert.deepEqual(campusesOf([cls('A', 'Solbosch'), cls('B', 'Érasme'), cls('C', 'solbosch '), cls('D')]), ['Solbosch', 'Érasme']);
  const rooms = ['S.UA2.114', 'S.UB1.1', 'H.1301', 'K.4.601', 'P.FORUM.A'].map((room, i) => ({ ...cls(`C${i}`, room), start: `${10 + i}:00`, end: `${10 + i}:45` }));
  assert.deepEqual(campusesOf(rooms), []);
  const day = (classes: BusyEvent[]) => computePersonalDay('2027-02-01', 'normal', { commuteMin: 20, dayStart: '08:00', dayEnd: '22:00', busyEvents: classes });
  assert.equal(day(withoutRooms(rooms)).fixedBlocks.filter((b) => b.kind === 'commute').length, 2, 'there and back');
  const two = [cls('A', 'Solbosch'), cls('B', 'Érasme')];
  assert.deepEqual(withoutRooms(two), two);
});
test('the names of the courses are found', () => {
  assert.deepEqual(courseNames([
    cls('INFO-F101 Algorithmique - Cours'), cls('Algorithmique (TP)', undefined, 2), cls('ALGORITHMIQUE', undefined, 3), cls('Algorithmique TP2', undefined, 4),
    cls('Labo de chimie', undefined, 5, '10:00'), cls('Cours : Bases de données - Groupe 3', undefined, 5, '12:30'), cls('Cours'), cls('Examen Algorithmique'), cls('TP'),
  ]), ['Algorithmique', 'Bases de données', 'Labo de chimie']);
  assert.deepEqual(courseNames([cls('Analyse 1'), cls('Analyse 2'), cls('C++')]), ['Analyse 1', 'Analyse 2', 'C++']);
  assert.deepEqual(courseNames([]), []);
});
test('an ordinary week is counted', () => {
  const period = { start: '2027-02-01', end: '2027-06-30' };
  assert.equal(weeklyCount([cls('A'), cls('B', undefined, 2)], period), 2);
  const dated = ['2027-02-01', '2027-02-02', '2027-02-08', '2027-02-09', '2027-02-15', '2027-07-05'].map((d) => cls('A', undefined, d));
  assert.equal(weeklyCount(dated, period), 2);
  assert.equal(weeklyCount([], period), 0);
});

/* ---- The message, the answer and the week ---- */
const NAMES = ['Algorithmique', 'Bases de données'];
const planned = (id: string, title: string) => ({ id, num: Number(id.slice(2)), title, sourceLabel: 'Syllabus', description: '' });
const written = (courseId: string, id: string, title: string) => ({
  id, courseId, num: Number(id.slice(2)), title, sources: ['Syllabus'], summary: '', estimatedMinutes: 60,
  sections: [{ id: `${id}-s1`, title: 'S', markdown: 'Texte' }], glossary: [], flashcards: [], quiz: [], exercises: [],
});

test('the message holds what the assistant needs and nothing private', () => {
  const draft = { ...DRAFT, classes: [LECTURE, { ...LECTURE, campus: 'Érasme' }], profile: { ...PROFILE, commuteByCampus: { Solbosch: 25 }, commuteMin: 37 } };
  for (const lang of ['fr', 'en'] as const) {
    const text = setupMessage(draft, NAMES, lang);
    for (const part of ['Droit', '2027-02-01', '2027-06-30', ...NAMES, '60 min']) assert.ok(text.includes(part), `${lang} ${part}`);
    for (const secret of ['Solbosch', 'Érasme', 'Football', '37', '25 min', '18:00', '09:00', 'http']) assert.ok(!text.includes(secret), `${lang} ${secret}`);
    const example = validateImportJson(text);
    assert.ok(example.ok && example.bundle.kind === 'term-bundle', `${lang} ${JSON.stringify(example)}`);
  }
  assert.ok(!/undefined|null|\{\w+\}/.test(setupMessage(newDraft(TODAY, null), [], 'fr')));
});
test('an answer brings its courses, and the setup keeps the rest', () => {
  const desk = applySetup(SAMPLE, DRAFT, TODAY, 'fr');
  const answer = [{ ...course('algo'), title: 'Algorithmique', plannedChapters: [planned('ch01', 'Tris'), planned('ch02', 'Graphes')] }, course('bdd')];
  const next = applySetupAnswer(desk, answer);
  assert.equal(next.term, desk.term);
  assert.deepEqual(next.courses.map((c) => c.id), ['algo', 'bdd']);
  assert.notEqual(next.courses[0].colorVar, next.courses[1].colorVar);
  assert.ok(next.courses[0].plannedChapters.every((p) => p.selfStudy));
  const state = { readSections: {}, quizResults: {}, exercisesDone: {}, exerciseGrades: {}, sm2Cards: {}, dayFeedbacks: {}, activity: {}, dayPlans: {}, dayModes: {}, pins: {} };
  const sessions = buildPlan(next.courses, state, +new Date('2027-02-01T07:00:00'), next.term, 'fr').days.flatMap((d) => d.blocks.filter((b) => b.kind === 'study' && b.courseId === 'algo'));
  assert.ok(sessions.length > 0, 'chapters without content get sessions');
  assert.ok(validateImportJson(serializeCatalog(next)).ok);
});
test('a second answer adds to the first and loses nothing', () => {
  const desk = applySetup(SAMPLE, DRAFT, TODAY, 'fr');
  const mine = { ...course('algorithmique'), title: 'Algorithmique', plannedChapters: [planned('ch01', 'Chapitre 1'), planned('ch02', 'Chapitre 2')], chapters: [written('algorithmique', 'ch02', 'Chapitre 2')] };
  const next = applySetupAnswer({ ...desk, courses: [mine, course('droit')] }, [
    { ...course('algo'), title: 'algorithmique', plannedChapters: [planned('ch01', 'Tris')], chapters: [written('algo', 'ch01', 'Tris')] },
  ]);
  assert.deepEqual(next.courses.map((c) => c.id).sort(), ['algorithmique', 'droit']);
  const algo = next.courses.find((c) => c.id === 'algorithmique')!;
  assert.deepEqual(algo.plannedChapters.map((p) => p.title), ['Tris', 'Chapitre 2']);
  assert.deepEqual(algo.chapters.map((ch) => [ch.id, ch.courseId]), [['ch01', 'algorithmique'], ['ch02', 'algorithmique']]);
  assert.ok(validateImportJson(serializeCatalog(next)).ok);
});
test('what the assistant does not know never erases what the student typed', () => {
  const desk = applySetup(SAMPLE, DRAFT, TODAY, 'fr');
  const mine = { ...course('algo'), code: 'INFO-F101', professor: 'Dupont', professorAdviceMarkdown: 'Conseil', exam: { ...course('algo').exam, dateIso: '2027-06-10T09:00:00', dateLabel: 'jeu. 10 juin' } };
  const kept = applySetupAnswer({ ...desk, courses: [mine] }, [course('algo')]).courses[0];
  assert.deepEqual([kept.code, kept.title, kept.professor, kept.professorAdviceMarkdown, kept.exam], [mine.code, mine.title, 'Dupont', 'Conseil', mine.exam]);
  const dated = { ...course('algo'), professor: 'Martin', exam: { ...mine.exam, dateIso: '2027-06-12T09:00:00' } };
  const got = applySetupAnswer({ ...desk, courses: [course('algo')] }, [dated]).courses[0];
  assert.deepEqual([got.professor, got.exam.dateIso], ['Martin', '2027-06-12T09:00:00']);
});
test('the week shown is the one of the planner', () => {
  const profile = { ...PROFILE, restWeekdays: [7], maxDailyStudyMin: 120 };
  const { term } = applySetup(SAMPLE, { ...DRAFT, profile, period: { start: '2027-02-03', end: '2027-06-30' } }, TODAY, 'fr');
  const week = setupWeek(term, TODAY, 'fr');
  assert.equal(week.monday, '2027-02-08', 'the first full week');
  const days = enumerateDates('2027-02-08', '2027-02-14');
  const slots = days.flatMap((d, i) => (i === 6 ? [] : computePersonalDay(d, 'normal', term.personalSchedule!, 'fr').slots.map((s) => [i + 1, s.start, s.end])));
  assert.deepEqual(week.blocks.filter((b) => b.kind === 'study').map((b) => [b.day, b.start, b.end]), slots);
  assert.deepEqual(week.blocks.filter((b) => b.kind !== 'study').map((b) => [b.kind, b.day]), [['class', 1], ['own', 3]]);
  assert.ok(week.studyMin > 0 && week.studyMin <= 6 * 120);
  assert.equal(week.restDays, 1);
  assert.equal(week.busyEvenings, 1);
});
test('a week without classes gives way to the next one', () => {
  const at = (day: string, period = DRAFT.period) => setupWeek(applySetup(SAMPLE, { ...DRAFT, period, classes: [on(day)] }, TODAY, 'fr').term, TODAY, 'fr').monday;
  assert.equal(at('2027-02-18'), '2027-02-15');
  assert.equal(at('2027-07-02'), '2027-02-01', 'none at all: the first one');
  assert.equal(at('2027-07-02', { start: '2027-01-20', end: '2027-01-23' }), '2027-01-18', 'a very short term');
});

console.log(`Setup: ${n} tests passed`);
