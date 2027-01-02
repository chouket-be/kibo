import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { DEFAULT_STATE } from '../src/store/state';
import { parseIcsToBusyEvents } from '../src/utils/icsParser';
import { extractJsonPayload, validateImportJson } from '../src/utils/importValidation';
import { buildCourseSynthesisMarkdown } from '../src/utils/synthesisExport';
import { sourceLink } from '../src/utils/sourceLink';
import { questionsBySection } from '../src/utils/sectionQuestions';
import type { Chapter } from '../src/types/course';
import {
  chooseCatalog,
  SAMPLE,
} from '../src/store/catalog';
import { buildPlan } from '../src/utils/planner';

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

const sampleChapter = {
  kind: 'chapter-bundle',
  courseId: 'cs101',
  chapter: {
    id: 'ch01',
    courseId: 'cs101',
    num: 1,
    title: 'Graphs',
    sources: ['Lecture 1.pdf'],
    summary: 'Intro to graphs',
    sections: [{ id: 's1', title: 'Basics', markdown: 'A graph $G = (V, E)$.' }],
    glossary: [{ id: 'g1', term: 'Vertex', def: 'A node.' }],
    flashcards: [{ id: 'fc1', q: 'What is $|V|$?', a: 'Number of vertices.' }],
    quiz: [{ id: 'q1', type: 'mcq', q: 'Pick 0', options: ['A', 'B'], answer: 0, explain: 'A is right.' }],
    exercises: [{ id: 'ex1', title: 'Ex 1', source: 'TD1', difficulty: 'easy', statement: '...', hints: [], solution: '...' }],
  },
};

test('chapters can reuse installed simulators but cannot supply code or broken references', () => {
  for (const [simulatorIds, valid] of [
    [['retention-curve'], true], ['retention-curve', false], [['unknown'], false],
    [['retention-curve', 'retention-curve'], false], [[{ render: 'alert(1)' }], false],
  ] as const) {
    const chapter = { ...sampleChapter.chapter, simulatorIds };
    assert.equal(validateImportJson(JSON.stringify({ ...sampleChapter, chapter })).ok, valid);
  }
});

const tf = (id: string, q: string) => ({ id, type: 'tf' as const, q, answer: true, explain: 'Because.' });
const linkedChapter = {
  ...sampleChapter.chapter,
  simulatorIds: ['retention-curve'],
  quiz: [tf('qa', 'Dijkstra relaxation'), tf('qb', 'Dijkstra priority queue'), tf('qc', 'Dijkstra shortest paths')],
  sections: [
    { id: 's1', title: 'Dijkstra', markdown: 'Dijkstra shortest paths.', questionIds: ['qb', 'qa'], simulatorIds: ['retention-curve'], exerciseIds: ['ex1'] },
    { id: 's2', title: 'Nothing', markdown: 'Dijkstra priority queue relaxation.', questionIds: [] },
    { id: 's3', title: 'Automatic', markdown: 'Dijkstra.' },
  ],
};

test('explicit section references survive an import and replace automatic matching', () => {
  const res = validateImportJson(JSON.stringify({ ...sampleChapter, chapter: linkedChapter }));
  assert.ok(res.ok && res.bundle.kind === 'chapter-bundle', res.ok ? '' : res.errors.join('\n'));
  const { chapter } = res.bundle;
  assert.deepEqual(chapter.sections, linkedChapter.sections);
  const found = questionsBySection(chapter);
  assert.deepEqual(Object.values(found).map((list) => list.map((q) => q.id)), [['qb', 'qa'], [], ['qc']]);
});

test('sections without explicit questions keep automatic matching', () => {
  const legacy: Chapter = {
    ...sampleChapter.chapter,
    courseId: 'cs101',
    quiz: [tf('qa', 'Dijkstra relaxation')],
    sections: [{ id: 's1', title: 'Trees', markdown: 'Spanning trees.' }, { id: 's2', title: 'Dijkstra', markdown: 'Edge relaxation.' }],
  };
  assert.deepEqual(questionsBySection(legacy).s2.map((q) => q.id), ['qa']);
  assert.deepEqual(questionsBySection(legacy).s1, []);
});

test('section references must be unique IDs of items the chapter owns', () => {
  for (const field of ['questionIds', 'exerciseIds', 'simulatorIds'] as const) {
    const own = { questionIds: 'qa', exerciseIds: 'ex1', simulatorIds: 'retention-curve' }[field];
    for (const value of [own, null, ['unknown'], ['constructor'], [own, own], [1], [{ id: own }]]) {
      const sections = [{ id: 's1', title: 'T', markdown: 'Text.', [field]: value }];
      const res = validateImportJson(JSON.stringify({ ...sampleChapter, chapter: { ...linkedChapter, sections } }));
      assert.ok(!res.ok && res.errors.some((e) => e.includes(`"${field}"`)), `${field}: ${JSON.stringify(value)}`);
    }
  }
  const { simulatorIds: _, ...noSims } = linkedChapter;
  assert.equal(validateImportJson(JSON.stringify({ ...sampleChapter, chapter: noSims })).ok, false, 'installed but not listed by the chapter');
});

test('extracts JSON from markdown code fence', () => {
  const wrapped = `Sure! Here is your bundle:\n\n\`\`\`json\n${JSON.stringify(sampleChapter, null, 2)}\n\`\`\`\n\nGood luck!`;
  const res = validateImportJson(wrapped);
  assert.equal(res.ok, true);
});

test('extracts JSON surrounded by prose without fences', () => {
  const wrapped = `Here is the output: ${JSON.stringify(sampleChapter)} Let me know if you need more.`;
  const extracted = extractJsonPayload(wrapped);
  assert.ok(extracted.startsWith('{') && extracted.endsWith('}'));
  const res = validateImportJson(wrapped);
  assert.equal(res.ok, true);
});

test('rejects __proto__ keys inside fenced JSON', () => {
  const evil = '```json\n{"kind":"chapter-bundle","courseId":"cs101","chapter":{"__proto__":{"polluted":true}}}\n```';
  const res = validateImportJson(evil);
  assert.equal(res.ok, false);
  if (!res.ok) assert.ok(res.errors.some((e) => e.includes('forbidden keys')));
});

test('lessons and answers must stand alone, but source citations remain valid', () => {
  const bundle = structuredClone(sampleChapter);
  bundle.chapter.sources = ['Lecture 1.pdf, slide 8'];
  assert.equal(validateImportJson(JSON.stringify(bundle)).ok, true);
  for (const text of ['voir slide x', 'Voir la **diapositive 8**.', 'See slides 4–6', 'Cf. diapo 7']) {
    bundle.chapter.sections[0].markdown = text;
    assert.equal(validateImportJson(JSON.stringify(bundle)).ok, false, text);
  }
  bundle.chapter.sections[0].markdown = 'A complete explanation.';
  bundle.chapter.exercises[0].solution = 'Refer to slide 2.';
  assert.equal(validateImportJson(JSON.stringify(bundle)).ok, false);
});

test('original documents are optional and only HTTPS addresses become links', () => {
  const href = 'https://example.edu/lecture(1).pdf#page=8';
  assert.deepEqual(sourceLink(`[Lecture 1, p. 8](${href})`), { label: 'Lecture 1, p. 8', href });
  assert.equal(sourceLink(href)?.href, href);
  for (const citation of ['Cours.pdf (p. 7)', '[x](file:///tmp/x)', '[x](javascript:alert(1))', 'https://', 'https://user:pass@example.edu/x']) {
    assert.equal(sourceLink(citation), null);
  }
  const bad = { ...sampleChapter.chapter, sources: [{ label: 'Lecture' }] };
  assert.equal(validateImportJson(JSON.stringify({ ...sampleChapter, chapter: bad })).ok, false);
});

test('rejects unbalanced math delimiters', () => {
  const bad = JSON.parse(JSON.stringify(sampleChapter));
  bad.chapter.sections[0].markdown = 'Broken math $x + y';
  const res = validateImportJson(JSON.stringify(bad));
  assert.equal(res.ok, false);
  if (!res.ok) assert.ok(res.errors.some((e) => e.includes('Unbalanced $')));
});

test('validates schedule-bundle with commute and rejects invalid event range', () => {
  const good = {
    kind: 'schedule-bundle',
    personalSchedule: {
      commuteMin: 30,
      dayStart: '08:00',
      dayEnd: '21:30',
      busyEvents: [{ day: 1, start: '09:00', end: '11:00', title: 'Lecture', location: 'campus' }],
    },
  };
  assert.equal(validateImportJson(JSON.stringify(good)).ok, true);

  const badRange = {
    kind: 'schedule-bundle',
    personalSchedule: {
      commuteMin: 300,
      dayStart: '08:00',
      dayEnd: '21:30',
      busyEvents: [{ day: 1, start: '11:00', end: '09:00', title: 'Backwards' }],
    },
  };
  const res = validateImportJson(JSON.stringify(badRange));
  assert.equal(res.ok, false);
});

test('buildCourseSynthesisMarkdown bundles progress, errors, notes, and highlights in one file', () => {
  const course = COURSES[0];
  const ch = course.chapters[0];
  const state = {
    ...DEFAULT_STATE,
    quizResults: { [`${course.id}:${ch.id}:${ch.quiz[0].id}`]: { correct: false, attempts: 1, lastAnswered: 1000, missedAt: 1000 } },
    exerciseGrades: { [`${course.id}:${ch.id}:${ch.exercises[0].id}`]: { grade: 'failed' as const, at: 1000 } },
    chapterNotes: { [`${course.id}:${ch.id}`]: { text: 'Remember to double-check units.', at: 1000 } },
    highlights: { [`${course.id}:${ch.id}:h1`]: { sectionId: ch.sections[0].id, start: 0, end: 10, quote: 'Active recall works', note: 'Key rule', at: 1000 } },
  };
  const md = buildCourseSynthesisMarkdown(course, state, 2000);
  assert.ok(md.includes('Live Mastery & Observed Difficulties'));
  assert.ok(md.includes(ch.quiz[0].q));
  assert.ok(md.includes(ch.exercises[0].title));
  assert.ok(md.includes('Remember to double-check units.'));
  assert.ok(md.includes('Active recall works'));
  assert.ok(md.includes('Course Content Digest'));
});

test('parseIcsToBusyEvents handles folded lines, weekly RRULE, UTC/local times, remote detection, all-day skip, and dedup', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'DTSTART;TZID=Europe/Brussels:20270104T090000',
    'DTEND;TZID=Europe/Brussels:20270104T110000',
    'RRULE:FREQ=WEEKLY;BYDAY=MO,WE',
    'SUMMARY:ALGO301',
    '  Lecture\\, Part 1',
    'LOCATION:Auditoire A.01',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;TZID=Europe/Brussels:20270104T090000',
    'DTEND;TZID=Europe/Brussels:20270104T110000',
    'RRULE:FREQ=WEEKLY;BYDAY=MO',
    'SUMMARY:ALGO301 Lecture, Part 1',
    'LOCATION:Auditoire A.01',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART:20270106T140000Z',
    'DTEND:20270106T153000Z',
    'SUMMARY:Q&A Session (Zoom)',
    'LOCATION:https://zoom.us/j/123',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20270110',
    'DTEND;VALUE=DATE:20270111',
    'SUMMARY:Holiday',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-01-14' });
  assert.equal(res.skippedAllDay, 1);
  // MO + WE recurring (deduped MO) + 1 dated Zoom Q&A = 3 events
  assert.equal(res.events.length, 3);
  const mo = res.events.find((e) => e.day === 1)!;
  assert.equal(mo.title, 'ALGO301 Lecture, Part 1');
  assert.equal(mo.location, 'campus');
  const zoom = res.events.find((e) => typeof e.day === 'string')!;
  assert.equal(zoom.location, 'home');
});

test('parseIcsToBusyEvents keeps a hyphenated place whole as the campus', () => {
  const campus = (location: string) => parseIcsToBusyEvents(
    ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART:20270106T090000', 'DTEND:20270106T110000', 'SUMMARY:CM', `LOCATION:${location}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'),
  ).events[0].campus;
  assert.equal(campus('Sainte-Barbe'), 'Sainte-Barbe');
  assert.equal(campus('Louvain-la-Neuve, BARB 91'), 'Louvain-la-Neuve');
  assert.equal(campus('Solbosch - UB2'), 'Solbosch');
  assert.equal(campus('BARB-91'), 'BARB');
});

test('parseIcsToBusyEvents expands weekly RRULE with UNTIL, skips EXDATE, and computes end time from DURATION', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'DTSTART;TZID=Europe/Brussels:20270104T090000',
    'DURATION:PT1H30M',
    'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270112T000000Z',
    'EXDATE:20270111T090000',
    'SUMMARY:INFO101 Lab',
    'LOCATION:Room B.02',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const expectedStart = new Date('2027-01-04T08:00:00Z');
  const expectedEnd = new Date('2027-01-04T09:30:00Z');
  const fmtHHMM = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-01-31' });
  assert.deepEqual(
    res.events.map((e) => ({ day: e.day, start: e.start, end: e.end, title: e.title, location: e.location })),
    [{ day: '2027-01-04', start: fmtHHMM(expectedStart), end: fmtHHMM(expectedEnd), title: 'INFO101 Lab', location: 'campus' }]
  );
  assert.ok(res.events.some((e) => e.day === '2027-01-04'));
  assert.ok(!res.events.some((e) => e.day === '2027-01-11'));
  assert.ok(!res.events.some((e) => e.day === '2027-01-18'));
});

const JANUARY = { periodStart: '2027-01-01', periodEnd: '2027-01-31' };
const icsOf = (...events: string[][]) =>
  ['BEGIN:VCALENDAR', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const slots = (ics: string) => parseIcsToBusyEvents(ics, JANUARY).events.map((e) => `${e.day} ${e.start}-${e.end} ${e.title}`);
const MONDAY_CLASS = ['UID:algo', 'DTSTART:20270104T090000', 'DTEND:20270104T110000', 'SUMMARY:Algo'];

test('ics: a cancelled class is left out, alone, as a series or as one date of a series', () => {
  assert.deepEqual(slots(icsOf([...MONDAY_CLASS, 'STATUS:CANCELLED'])), []);
  assert.deepEqual(slots(icsOf([...MONDAY_CLASS, 'RRULE:FREQ=WEEKLY', 'STATUS:CANCELLED'])), []);
  assert.deepEqual(slots(icsOf([...MONDAY_CLASS, 'STATUS:CONFIRMED'])), ['2027-01-04 09:00-11:00 Algo']);
  const oneDate = ['UID:algo', 'RECURRENCE-ID:20270111T090000', 'DTSTART:20270111T090000', 'DTEND:20270111T110000', 'SUMMARY:Algo', 'STATUS:CANCELLED'];
  assert.deepEqual(slots(icsOf([...MONDAY_CLASS, 'RRULE:FREQ=WEEKLY'], oneDate)), [
    '2027-01-04 09:00-11:00 Algo',
    '2027-01-18 09:00-11:00 Algo',
    '2027-01-25 09:00-11:00 Algo',
  ]);
});

test('ics: a moved class replaces its original date, whatever the order in the file', () => {
  const series = [...MONDAY_CLASS, 'RRULE:FREQ=WEEKLY;COUNT=3'];
  const moved = ['UID:algo', 'RECURRENCE-ID:20270111T090000', 'DTSTART:20270113T140000', 'DTEND:20270113T160000', 'SUMMARY:Algo'];
  const other = ['UID:other', 'DTSTART:20270111T090000', 'DTEND:20270111T110000', 'RRULE:FREQ=WEEKLY;COUNT=1', 'SUMMARY:Other'];
  const expected = ['2027-01-04 09:00-11:00 Algo', '2027-01-11 09:00-11:00 Other', '2027-01-13 14:00-16:00 Algo', '2027-01-18 09:00-11:00 Algo'];
  assert.deepEqual(slots(icsOf(series, moved, other)), expected);
  assert.deepEqual(slots(icsOf(moved, other, series)), expected);
});

test('ics: a daily event is kept on each of its days', () => {
  const daily = (rule: string) => parseIcsToBusyEvents(icsOf([...MONDAY_CLASS, `RRULE:FREQ=DAILY${rule}`]), JANUARY).events.map((e) => e.day);
  assert.deepEqual(daily(';COUNT=3'), ['2027-01-04', '2027-01-05', '2027-01-06']);
  assert.deepEqual(daily(';INTERVAL=2;UNTIL=20270109'), ['2027-01-04', '2027-01-06', '2027-01-08']);
  assert.deepEqual(daily(';BYDAY=MO,TU,WE,TH,FR;COUNT=6').slice(-2), ['2027-01-08', '2027-01-11']);
  const endless = daily('');
  assert.deepEqual([endless.length, endless[0], endless.at(-1)], [28, '2027-01-04', '2027-01-31']);
  // Started before the study period: the two-day rhythm still counts from the first day.
  const early = ['DTSTART:20261230T090000', 'DTEND:20261230T100000', 'RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20270105', 'SUMMARY:Early'];
  assert.deepEqual(parseIcsToBusyEvents(icsOf(early), JANUARY).events.map((e) => e.day), ['2027-01-01', '2027-01-03', '2027-01-05']);
});

test('ics: a reminder never changes the title or the length of its class', () => {
  const alarm = ['BEGIN:VALARM', 'ACTION:EMAIL', 'TRIGGER:-PT15M', 'SUMMARY:Reminder', 'DURATION:PT5M', 'REPEAT:2', 'END:VALARM'];
  const timed = ['DTSTART:20270104T090000', 'DURATION:PT2H', 'SUMMARY:Algo'];
  assert.deepEqual(slots(icsOf([...timed, ...alarm])), ['2027-01-04 09:00-11:00 Algo']);
  assert.deepEqual(slots(icsOf([...alarm, ...timed])), ['2027-01-04 09:00-11:00 Algo']);
});

test('ics: monthly and yearly rules keep every date', () => {
  const days = (start: string, rule: string, ...more: string[]) =>
    parseIcsToBusyEvents(icsOf([`DTSTART:${start}T090000`, 'DURATION:PT1H', `RRULE:${rule}`, 'SUMMARY:Meeting', ...more]), {
      periodStart: '2027-01-01',
      periodEnd: '2027-05-31',
    }).events.map((e) => e.day);
  assert.deepEqual(days('20270104', 'FREQ=MONTHLY;BYDAY=1MO;COUNT=3'), ['2027-01-04', '2027-02-01', '2027-03-01']);
  assert.deepEqual(days('20270129', 'FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20270331'), ['2027-01-29', '2027-02-26', '2027-03-26']);
  assert.deepEqual(days('20270105', 'FREQ=MONTHLY;BYDAY=TU;BYSETPOS=1;COUNT=2'), ['2027-01-05', '2027-02-02']);
  assert.deepEqual(days('20270131', 'FREQ=MONTHLY'), ['2027-01-31', '2027-03-31', '2027-05-31']);
  assert.deepEqual(days('20270131', 'FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=2'), ['2027-01-31', '2027-02-28']);
  assert.deepEqual(days('20261115', 'FREQ=MONTHLY;INTERVAL=2;COUNT=3'), ['2027-01-15', '2027-03-15']);
  assert.deepEqual(days('20270104', 'FREQ=MONTHLY;BYDAY=1MO;COUNT=3', 'EXDATE:20270201T090000'), ['2027-01-04', '2027-03-01']);
  assert.deepEqual(days('20200310', 'FREQ=YEARLY'), ['2027-03-10']);
  assert.deepEqual(days('20270310', 'FREQ=YEARLY;INTERVAL=1000000'), ['2027-03-10']);
  assert.equal(parseIcsToBusyEvents(icsOf(['DTSTART:20270310T090000', 'DURATION:PT1H', 'RRULE:FREQ=YEARLY;UNTIL=99991231'])).events.length, 7973);
  assert.deepEqual(days('20260202', 'FREQ=YEARLY;BYMONTH=2,4;BYDAY=1MO'), ['2027-02-01', '2027-04-05']);
});

test('ics: a list of dates keeps every date, with its own time, except the moved or cancelled ones', () => {
  const listed = [...MONDAY_CLASS, 'RDATE:20270106T140000,20270112T090000', 'RDATE;VALUE=PERIOD:20270120T100000/PT1H,20270121T100000/20270121T103000', 'RDATE:20270301T090000'];
  assert.deepEqual(slots(icsOf(listed)), [
    '2027-01-04 09:00-11:00 Algo',
    '2027-01-06 14:00-16:00 Algo',
    '2027-01-12 09:00-11:00 Algo',
    '2027-01-20 10:00-11:00 Algo',
    '2027-01-21 10:00-10:30 Algo',
  ]);
  const cancelled = (day: string, time: string) => ['UID:algo', `RECURRENCE-ID:${day}T${time}`, `DTSTART:${day}T${time}`, 'DURATION:PT2H', 'STATUS:CANCELLED'];
  assert.deepEqual(slots(icsOf([...MONDAY_CLASS, 'RDATE:20270106T140000,20270112T090000'], cancelled('20270104', '090000'), cancelled('20270106', '140000'))), [
    '2027-01-12 09:00-11:00 Algo',
  ]);
});

const workspace = (courses: unknown[], storageKey = 'tiwi:mine:v1') =>
  JSON.stringify({ kind: 'term-bundle', term: { sessionTitle: 'My session', storageKey, period: { start: '2027-02-01', end: '2027-02-20', label: 'Plan' } }, courses });

test('a workspace without courses opens as the student\'s own empty desk, not the sample', () => {
  const got = chooseCatalog(null, workspace([]));
  assert.deepEqual([got.term.sessionTitle, got.term.period.start, got.courses.length, got.isCustom], ['My session', '2027-02-01', 0, true]);
  assert.deepEqual(got.errors, []);
  assert.equal(buildPlan(got.courses, DEFAULT_STATE, Date.parse('2027-02-02T10:00:00'), got.term).days.length, 20);
});

test('an empty desk saved in the browser stays empty', () => {
  const first = chooseCatalog(null, workspace([]));
  const again = chooseCatalog({ term: first.term, courses: [], updatedAt: 1 }, null);
  assert.deepEqual([again.courses.length, again.isCustom], [0, true]);
});

test('importing a file without courses is still refused', () => {
  assert.equal(validateImportJson(workspace([])).ok, false);
});

test('an unreadable workspace file reports its errors and never shows the sample', () => {
  for (const text of ['{ "kind": "term-bundle", "courses": [', workspace([{ id: 'Bad Id' }]), JSON.stringify(sampleChapter)]) {
    const got = chooseCatalog(null, text);
    assert.ok(got.errors.length > 0);
    assert.deepEqual([got.courses.length, got.isCustom], [0, true]);
  }
  const saved = { term: chooseCatalog(null, workspace([])).term, courses: COURSES, updatedAt: 1 };
  const kept = chooseCatalog(saved, 'not json');
  assert.ok(kept.errors.length > 0);
  assert.equal(kept.courses, COURSES);
});

test('without a workspace file or saved courses, the sample is shown and marked as such', () => {
  const got = chooseCatalog(null, null);
  assert.deepEqual([got.courses, got.isCustom], [SAMPLE.courses, false]);
  assert.deepEqual(got.courses.map((c) => c.id), COURSES.map((c) => c.id));
});

console.log(`${n} import tests passed`);
