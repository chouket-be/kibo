import assert from 'node:assert/strict';
import { applyTermImport, lostContent, SAMPLE, serializeCatalog, type Catalog } from '../src/store/catalog';
import { addCourse, draftOf, minChapters, ownContent, parsePairs, readingMinutes, removeCourse, updateCourse, updateSession, writeOwnChapter, type CourseDraft } from '../src/store/catalogEdit';
import { COURSES } from '../src/data';
import { validateImportJson } from '../src/utils/importValidation';
import { chapterMastery } from '../src/utils/mastery';
import { buildPlan, type PlannerState } from '../src/utils/planner';
import { isSelfStudy, studyChapters } from '../src/utils/selfStudy';
import { studyTarget } from '../src/utils/studyDay';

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

const TODAY = '2026-12-28';
const draft = (over: Partial<CourseDraft> = {}): CourseDraft => ({
  code: 'ALGO', title: 'Algorithmique', date: '2027-01-20', time: '08:30', professor: '', room: '', format: 'Written',
  chapters: ['Complexité', 'Tris', 'Graphes'].map((title) => ({ title })), ...over,
});
const desk: Catalog = {
  term: { ...SAMPLE.term, storageKey: 'tiwi:mine:v1', sessionTitle: 'Examens · Janvier 2027', period: { start: TODAY, end: '2027-01-25', label: 'x' } },
  courses: [], isCustom: true,
};
const evidence = (): PlannerState => ({
  readSections: {}, quizResults: {}, exercisesDone: {}, exerciseGrades: {}, sm2Cards: {},
  dayFeedbacks: {}, activity: {}, dayPlans: {}, dayModes: {}, pins: {},
});
const at = (date: string, time = '08:00') => +new Date(`${date}T${time}:00`);
const plan = (c: Catalog, state = evidence(), now = at(TODAY)) => buildPlan(c.courses, state, now, c.term, 'fr');
const sessions = (c: Catalog, state = evidence(), now = at(TODAY)) =>
  plan(c, state, now).days.flatMap((d) => d.blocks.filter((b) => b.kind === 'study').map((b) => ({ ...b, date: d.date })));
const readable = (c: Catalog) => {
  const res = validateImportJson(serializeCatalog(c), { allowEmptyCourses: true });
  assert.ok(res.ok, res.ok ? '' : res.errors.join('\n'));
};
const written = (id: string, courseId: string) => ({ ...COURSES[0].chapters[1], id, courseId, title: 'Rédigé' });

test('a course typed in the form gets sessions before its exam, without any content', () => {
  const c = addCourse(desk, draft(), TODAY, 'fr');
  readable(c);
  const got = sessions(c);
  assert.ok(got.length > 0);
  assert.deepEqual([...new Set(got.map((s) => s.chapterId))].sort(), ['ch01', 'ch02', 'ch03']);
  assert.ok(got.every((s) => s.date < '2027-01-20'));
  assert.ok(!got.some((s) => /flashcards|quiz|simulateurs/i.test(s.subtitle ?? '')), 'no advice about content that does not exist');
  assert.equal(studyTarget(got[0], c.courses[0]).href, '#/course/algo');
  const exam = plan(c).days.find((d) => d.isExamDay)!;
  assert.equal(exam.date, '2027-01-20');
  const block = exam.blocks.find((b) => b.kind === 'exam')!;
  assert.deepEqual([block.start, block.subtitle], ['08:30', 'Écrit']);
});

test('chapters queued for an agent still get no session', () => {
  const c = addCourse(desk, draft(), TODAY, 'fr');
  c.courses[0].plannedChapters = c.courses[0].plannedChapters.map(({ selfStudy: _, ...p }) => p);
  assert.equal(sessions(c).length, 0);
});

test('the check-in gives the level of a chapter without content', () => {
  const c = addCourse(desk, draft(), TODAY, 'fr');
  const ch = studyChapters(c.courses[0])[0];
  const state = evidence();
  const key = 'algo:ch01';
  const rate = (date: string, score: number) => {
    state.dayFeedbacks[date] = {
      dayFeeling: 80, savedAt: 1,
      lessons: { [key]: { key, courseId: 'algo', chapterId: 'ch01', chapterTitle: ch.title, score } },
    } as PlannerState['dayFeedbacks'][string];
  };
  assert.equal(chapterMastery(ch, state, at(TODAY)).started, false);
  rate(TODAY, 90);
  const good = chapterMastery(ch, state, at(TODAY, '20:00'));
  assert.deepEqual([good.level, good.checked, good.difficult], [90, true, false]);
  assert.ok(chapterMastery(ch, state, at('2027-01-10')).level < 90, 'it fades with time');
  const next = () => sessions(c, state, at('2026-12-29')).find((s) => s.chapterId === 'ch01')!;
  const later = next();
  rate(TODAY, 20);
  assert.equal(chapterMastery(ch, state, at(TODAY, '20:00')).difficult, true);
  const soon = next();
  assert.ok(`${soon.date} ${soon.start}` < `${later.date} ${later.start}`, 'a low rating brings the chapter back sooner');
  assert.equal(soon.purpose, 'reinforce');
  // Later sessions without a new rating still move it forward.
  state.dayPlans['2026-12-30'] = { frozen: true, slots: [{ slot: 0, key, purpose: 'learn', reason: '', done: true }] };
  assert.equal(chapterMastery(ch, state, at('2026-12-30', '20:00')).level, 40);
});

test('unknown date, unknown time and a late exam', () => {
  const none = addCourse(desk, draft({ date: '', time: '' }), TODAY, 'fr');
  readable(none);
  assert.equal(none.courses[0].exam.dateIso, 'TBA');
  assert.ok(sessions(none).length > 0);
  const noTime = addCourse(desk, draft({ time: '' }), TODAY, 'fr');
  assert.match(plan(noTime).days.find((d) => d.isExamDay)!.blocks.find((b) => b.kind === 'exam')!.subtitle!, /heure à confirmer/);
  assert.equal(draftOf(noTime.courses[0]).time, '');
  const late = draft({ date: '2027-02-03' });
  assert.ok(!plan(addCourse(desk, late, TODAY, 'fr')).days.some((d) => d.isExamDay));
  const longer = addCourse(desk, late, TODAY, 'fr', '2027-02-03');
  assert.equal(longer.term.period.end, '2027-02-03');
  assert.ok(plan(longer).days.some((d) => d.isExamDay));
});

test('a first course leaves the sample and its progress alone', () => {
  const c = addCourse(SAMPLE, draft({ date: '2027-03-01' }), TODAY, 'fr');
  readable(c);
  assert.deepEqual([c.isCustom, c.courses.map((x) => x.id).join(), c.term.period.start, c.term.period.end], [true, 'algo', TODAY, '2027-03-01']);
  assert.notEqual(c.term.storageKey, SAMPLE.term.storageKey);
});

test('ids are readable and unique, a blank code uses the name, exams are in order', () => {
  let c = addCourse(desk, draft({ code: '', title: 'Réseaux & sécurité' }), TODAY, 'fr');
  c = addCourse(c, draft({ code: '', title: 'Réseaux & sécurité', date: '2027-01-10' }), TODAY, 'fr');
  c = addCourse(c, draft({ code: '漢字', date: '' }), TODAY, 'fr');
  readable(c);
  assert.deepEqual(c.courses.map((x) => x.id), ['reseaux-securite-2', 'reseaux-securite', 'course']);
  assert.equal(new Set(c.courses.map((x) => x.colorVar)).size, 3);
  assert.equal(draftOf(c.courses[0]).code, '');
});

test('a chapter name the student chose is never refused', () => {
  const c = addCourse(desk, draft({ chapters: [{ title: 'Révision : voir les slides' }, { title: 'Coûts $' }] }), TODAY, 'fr');
  readable(c);
  c.courses[0].plannedChapters[0].selfStudy = undefined;
  assert.equal(validateImportJson(serializeCatalog(c)).ok, false, 'still refused in the work of an agent');
});

test('saving a form without a change changes nothing, even on the sample course', () => {
  for (const course of [COURSES[0], addCourse(desk, draft(), TODAY, 'fr').courses[0]]) {
    const c: Catalog = { ...desk, courses: [course] };
    assert.deepEqual(updateCourse(c, course.id, draftOf(course), draftOf(course), 'fr'), c);
  }
});

test('an edit keeps what an agent wrote while the form was open', () => {
  const c = addCourse(desk, draft(), TODAY, 'fr');
  const before = draftOf(c.courses[0]);
  const [course] = c.courses;
  const agent: Catalog = {
    ...c,
    courses: [{
      ...course, professorAdviceMarkdown: 'Conseil', exam: { ...course.exam, room: 'A1' },
      plannedChapters: [...course.plannedChapters, { id: 'ch04', num: 4, title: 'Agent', sourceLabel: '', description: '' }],
      chapters: [written('ch03', 'algo'), written('ch04', 'algo')],
    }],
  };
  const after = { ...before, title: 'Algo avancée', chapters: [{ ...before.chapters[0], title: 'Coûts' }, { title: 'Neuf' }] };
  const got = updateCourse(agent, 'algo', before, after, 'fr')!;
  readable(got);
  const [x] = got.courses;
  assert.deepEqual([x.title, x.id, x.exam.room, x.professorAdviceMarkdown], ['Algo avancée', 'algo', 'A1', 'Conseil']);
  assert.deepEqual(x.plannedChapters.map((p) => `${p.id} ${p.title}`), ['ch01 Coûts', 'ch03 Graphes', 'ch04 Agent', 'ch05 Neuf']);
  assert.equal(x.chapters.length, 2, 'written chapters are never dropped');
  assert.equal(minChapters(agent.courses[0]), 4);
  assert.equal(updateCourse(desk, 'algo', before, after, 'fr'), null);
});

test('moving an exam keeps its length', () => {
  const [sample] = COURSES;
  const c: Catalog = { ...desk, courses: [{ ...sample, exam: { ...sample.exam, examDay: { timeStart: '09:00', timeEnd: '11:00' } } }] };
  const before = draftOf(c.courses[0]);
  const { exam } = updateCourse(c, sample.id, before, { ...before, date: '2027-01-15', time: '14:00' }, 'fr')!.courses[0];
  assert.deepEqual([exam.dateIso, exam.timeLabel, exam.examDay?.timeEnd, exam.room], ['2027-01-15T14:00:00', '14:00 – 16:00', '16:00', sample.exam.room]);
});

test('a course added on an empty desk, or after removing a wrong one, gets sessions the same day', () => {
  const state = evidence();
  assert.equal(plan(desk, state).toFreeze, undefined, 'an empty day is not stored');
  const c = addCourse(desk, draft(), TODAY, 'fr');
  const todays = () => plan(c, state).days[0].blocks.filter((b) => b.kind === 'study').length;
  for (const slots of [[], [{ slot: 0, key: 'gone:ch01', purpose: 'learn' as const, reason: '' }]]) {
    state.dayPlans[TODAY] = { frozen: true, slots };
    assert.ok(todays() > 0);
    assert.equal(plan(c, state).toFreeze?.over, state.dayPlans[TODAY]);
  }
  state.dayPlans[TODAY] = plan(c, state).toFreeze!.plan;
  assert.equal(plan(c, state).toFreeze, undefined, 'then the day stays fixed');
});

test('session: new name and dates, same progress key', () => {
  const c = updateSession(desk, { name: 'Examens · Juin 2027', start: '2027-05-20', end: '2027-06-30' });
  readable(c);
  assert.deepEqual([c.term.termBadge, c.term.storageKey, c.term.period.end], ['Juin 2027', 'tiwi:mine:v1', '2027-06-30']);
});

test('removing the last course leaves an empty desk of one’s own', () => {
  const c = removeCourse(addCourse(desk, draft(), TODAY, 'fr'), 'algo')!;
  readable(c);
  assert.deepEqual([c.courses.length, c.isCustom], [0, true]);
  assert.equal(removeCourse(c, 'algo'), null);
});

test('a file from an agent does not take the student’s chapters out of the schedule', () => {
  const c = addCourse(desk, draft(), TODAY, 'fr');
  const file = c.courses.map((x) => ({ ...x, plannedChapters: x.plannedChapters.map(({ selfStudy: _, ...p }) => p) }));
  assert.ok(sessions(applyTermImport(c, undefined, file)).length > 0);
});

const typed = (lesson: string, cards: string, questions: string, exercises = '', glossary = '') => ({
  lessonTitle: 'Mes notes', explain: 'Écrit par toi.', exerciseTitle: 'Exercice {n}', lesson,
  cards: parsePairs(cards).pairs, questions: parsePairs(questions).pairs,
  exercises: parsePairs(exercises).pairs, glossary: parsePairs(glossary).pairs,
});

test('pairs: one per line, code with :: kept whole, a line without an answer or a repeat named', () => {
  assert.deepEqual(parsePairs('a :: 1\n\nstd::vector :: tableau\r\nc\td').pairs, [['a', '1'], ['std::vector', 'tableau'], ['c', 'd']]);
  assert.deepEqual(parsePairs('a :: 1\nb :: 2\na :: 3'), { pairs: [], badLine: 3, twice: true });
  assert.equal(parsePairs('a :: 1\nsans réponse').badLine, 2);
  assert.equal(parsePairs('a :: ').badLine, 1);
});

test('a chapter typed by hand is saved, read back and edited without losing progress', () => {
  const start = addCourse(desk, draft(), TODAY, 'fr');
  const c = writeOwnChapter(start, 'algo', 'ch01', typed('Voir slide 3.', 'Tri ? :: Ordre', 'Coût ? :: n log n'))!;
  readable(c);
  const ch = c.courses[0].chapters[0];
  assert.deepEqual([ch.sections.length, ch.flashcards.length, ch.quiz.length, isSelfStudy(ch)], [1, 1, 1, false]);
  const again = writeOwnChapter(c, 'algo', 'ch01', typed('', 'Neuf ? :: 9\nTri ? :: Un ordre', ''))!.courses[0].chapters[0];
  assert.equal(again.flashcards[1].id, ch.flashcards[0].id);
  assert.equal(ownContent(again).cards, 'Neuf ? :: 9\nTri ? :: Un ordre');
});

test('typed exercises and glossary are read back, and alone they make a chapter', () => {
  const c = writeOwnChapter(addCourse(desk, draft(), TODAY, 'fr'), 'algo', 'ch01', typed('', '', '', 'Trie [3,1] :: [1,3]', 'Pile :: LIFO'))!;
  readable(c);
  const ch = c.courses[0].chapters[0];
  assert.deepEqual([ch.exercises[0].title, ch.glossary[0].term], ['Exercice 1', 'Pile']);
  const text = ownContent(ch);
  assert.deepEqual([text.exercises, text.glossary], ['Trie [3,1] :: [1,3]', 'Pile :: LIFO']);
});

test('a lesson alone is still studied from notes, and an emptied chapter stays planned', () => {
  const c = writeOwnChapter(addCourse(desk, draft(), TODAY, 'fr'), 'algo', 'ch01', typed('Mon texte', '', ''))!;
  assert.ok(isSelfStudy(c.courses[0].chapters[0]));
  const emptied = writeOwnChapter(c, 'algo', 'ch01', typed('', '', ''))!;
  assert.equal(emptied.courses[0].chapters.length, 0);
  assert.equal(studyChapters(emptied.courses[0]).length, 3);
});

test('hand-writing never replaces a chapter from an assistant, and the reverse is announced', () => {
  const c = addCourse(desk, draft(), TODAY, 'fr');
  const agent: Catalog = { ...c, courses: [{ ...c.courses[0], chapters: [written('ch01', 'algo')] }] };
  assert.equal(writeOwnChapter(agent, 'algo', 'ch01', typed('x', '', '')), null);
  const mine = writeOwnChapter(c, 'algo', 'ch01', typed('x', '', ''))!;
  assert.equal(lostContent(mine, agent.courses).chapters[0].count, 1);
  assert.equal(lostContent(agent, agent.courses).chapters.length, 0);
});

test('a first course typed beside courses of the engine keeps the progress key', () => {
  const sample: Catalog = { ...desk, isCustom: false };
  assert.equal(addCourse(sample, draft(), TODAY, 'fr', undefined, true).term.storageKey, sample.term.storageKey);
  assert.notEqual(addCourse(sample, draft(), TODAY, 'fr').term.storageKey, sample.term.storageKey);
});

test('a block of code stays in its item, and survives editing with the same ids', () => {
  const code = '```c\nint main() {\n\n\treturn x :: y; // $HOME\n}\n```';
  const text = `a :: 1\nQue fait ce code ? :: \n${code}\n\n${code}\n:: Rien\nSortie :: voici :\n${code}\nfin :: ok`;
  const got = parsePairs(text);
  assert.deepEqual(got.pairs, [['a', '1'], ['Que fait ce code ?', code], [code, 'Rien'], ['Sortie', `voici :\n${code}`], ['fin', 'ok']]);
  assert.deepEqual(got.lines, [1, 2, 10, 17, 24]);
  const save = (c: Catalog, exercises: string) => writeOwnChapter(c, 'algo', 'ch01', typed('', '', '', exercises))!;
  const first = save(addCourse(desk, draft(), TODAY, 'fr'), text);
  readable(first);
  const ch = first.courses[0].chapters[0];
  const again = save(first, ownContent(ch).exercises).courses[0].chapters[0];
  assert.deepEqual(again.exercises, ch.exercises);
  // One-line items keep their ids and their text
  assert.equal(ownContent(ch).exercises.split('\n')[0], 'a :: 1');
  assert.deepEqual(parsePairs('Q\n```\nx\n``` :: ```\ny\n```').pairs, [['Q\n```\nx\n```', '```\ny\n```']]);
});

test('a block that is never closed is refused, never merged', () => {
  assert.deepEqual(parsePairs('a :: 1\nb ::\n```c\nx'), { pairs: [], badLine: 2, open: true });
  assert.equal(parsePairs('a ::\n```c\nx\nb ::\n```c\ny\n```').open, true);
});

test('a second item that a block would swallow is refused, and taken after a blank line', () => {
  const text = 'Q1 :: A1\n```c\nx\n``` :: 4';
  assert.deepEqual(parsePairs(text), { pairs: [], badLine: 4, joined: true });
  assert.deepEqual(parsePairs(text.replace('\n', '\n\n')).pairs, [['Q1', 'A1'], ['```c\nx\n```', '4']]);
  assert.deepEqual(parsePairs('a :: b :: c').pairs, [['a', 'b :: c']]);
});

test('a name standing in for the code is never cut inside a word', () => {
  const title = 'Architecture des ordinateurs avancée';
  const c = addCourse(desk, draft({ code: '', title }), TODAY, 'fr');
  assert.equal(c.courses[0].code, 'Architecture des…');
  assert.equal(draftOf(c.courses[0]).code, '');
  // Saved cut mid-word before: repaired when saved again, under the same id
  const old: Catalog = { ...c, courses: [{ ...c.courses[0], code: title.slice(0, 24).trim() }] };
  assert.equal(draftOf(old.courses[0]).code, '');
  assert.deepEqual(updateCourse(old, old.courses[0].id, draftOf(old.courses[0]), draftOf(old.courses[0]), 'fr'), c);
});

test('reading time follows the lesson', () => {
  const chapter = (lesson: string) => writeOwnChapter(addCourse(desk, draft(), TODAY, 'fr'), 'algo', 'ch01', typed(lesson, 'q :: a', ''))!.courses[0].chapters[0];
  assert.equal(readingMinutes(chapter('mot '.repeat(900))), 5);
  assert.equal(readingMinutes(chapter('Voir slide 3.')), 1);
  assert.equal(readingMinutes(chapter('')), 0);
});

console.log(`${n} course form tests passed`);
