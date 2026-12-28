import assert from 'node:assert/strict';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { buildPlan } from '../src/utils/planner';
import { buildExamDayBlocks, computePersonalDay, makeFixedBlocks } from '../src/utils/scheduleEngine';
import type { CourseMeta } from '../src/types/course';

function flatten(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      for (const [k, v] of flatten(val as Record<string, unknown>, path)) {
        out.set(k, v);
      }
    } else {
      assert.equal(typeof val, 'string', `Expected string value at ${path}, got ${typeof val}`);
      out.set(path, val as string);
    }
  }
  return out;
}

const enMap = flatten(en as unknown as Record<string, unknown>);
const frMap = flatten(fr as unknown as Record<string, unknown>);

const enKeys = [...enMap.keys()].sort();
const frKeys = [...frMap.keys()].sort();

const missingInFr = enKeys.filter((k) => !frMap.has(k));
const extraInFr = frKeys.filter((k) => !enMap.has(k));

assert.deepEqual(missingInFr, [], `Missing keys in fr.ts: ${missingInFr.join(', ')}`);
assert.deepEqual(extraInFr, [], `Extra keys in fr.ts: ${extraInFr.join(', ')}`);

for (const [k, v] of enMap) {
  assert.ok(v.trim().length > 0, `Empty string in en.ts at ${k}`);
}

for (const [k, v] of frMap) {
  assert.ok(v.trim().length > 0, `Empty string in fr.ts at ${k}`);
  // Guard Chouket copy rule: never "IA" or "employé IA" in French UI strings (filenames like PREPARED-FOR-AI.md are allowed).
  assert.ok(
    !/\bIA\b/.test(v) && !/employé IA/i.test(v),
    `Forbidden term "IA" found in fr.ts at ${k}: ${v}`
  );
}

// Verify matching interpolation placeholders {name} across en and fr.
const extractVars = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
for (const k of enKeys) {
  const enVars = extractVars(enMap.get(k)!);
  const frVars = extractVars(frMap.get(k)!);
  assert.deepEqual(frVars, enVars, `Placeholder mismatch at ${k}: en=${enVars.join(',')} fr=${frVars.join(',')}`);
}

// Verify French planner & schedule engine outputs contain localized labels and zero forbidden IA terms.
const sampleCourse: CourseMeta = {
  id: 'cs101',
  code: 'CS101',
  title: 'Test Course',
  shortTitle: 'CS101',
  professor: 'Prof. Test',
  colorVar: 'var(--course-1)',
  softColorVar: 'var(--course-1-soft)',
  exam: {
    dateIso: '2027-01-12T09:00:00',
    dateLabel: '12 Jan 2027',
    timeLabel: '09:00 - 12:00',
    durationLabel: '3h',
    format: 'Written',
    room: 'A101',
    conditions: 'Closed book',
    weightSummary: '100%',
  },
  professorAdviceMarkdown: '',
  plannedChapters: [{ id: 'ch01', num: 1, title: 'Intro', sourceLabel: 'L1', description: 'Intro' }],
  chapters: [
    {
      id: 'ch01',
      courseId: 'cs101',
      num: 1,
      title: 'Intro',
      sources: ['L1.pdf'],
      summary: 'Summary',
      estimatedMinutes: 45,
      sections: [{ id: 's1', title: 'S1', markdown: 'Body' }],
      glossary: [],
      flashcards: [],
      quiz: [],
      exercises: [],
    },
  ],
};
const frPlan = buildPlan(
  [sampleCourse],
  {
    readSections: {},
    quizResults: {},
    exercisesDone: {},
    exerciseGrades: {},
    sm2Cards: {},
    dayFeedbacks: {},
    activity: {},
    dayPlans: {},
    dayModes: { '2027-01-05': 'rest' },
    pins: {},
  },
  +new Date('2027-01-04T08:00:00'),
  { period: { start: '2027-01-04', end: '2027-01-12', label: 'Blocus' }, schedulePreset: 'blocus' },
  'fr'
);
assert.equal(frPlan.days[1].adaptiveNote, 'Jour de repos\u00a0: les sessions sont reportées sur les autres jours.');
const frStudyBlock = frPlan.days[0].blocks.find((b) => b.kind === 'study');
assert.ok(frStudyBlock?.adaptiveReason?.includes('examen dans'), `Expected French adaptiveReason, got: ${frStudyBlock?.adaptiveReason}`);

// A chapter that was studied but never checked says so in French.
const studiedKey = `${sampleCourse.id}:${sampleCourse.chapters[0].id}`;
const frStudied = buildPlan(
  [sampleCourse],
  {
    readSections: { [`${studiedKey}:s1`]: true },
    quizResults: {},
    exercisesDone: {},
    exerciseGrades: {},
    sm2Cards: {},
    dayFeedbacks: {},
    activity: { [studiedKey]: { '2027-01-04': 2 } },
    dayPlans: {},
    dayModes: {},
    pins: {},
  },
  +new Date('2027-01-04T08:00:00'),
  { period: { start: '2027-01-04', end: '2027-01-12', label: 'Blocus' }, schedulePreset: 'blocus' },
  'fr'
);
const frReasons = frStudied.days.flatMap((d) => d.blocks.map((b) => b.adaptiveReason ?? ''));
assert.ok(frReasons.some((r) => /étudié, pas encore vérifié/i.test(r)), `Expected the French unchecked reason, got: ${frReasons.join(' | ')}`);

const frPersonal = computePersonalDay(
  '2027-01-04',
  'normal',
  {
    commuteMin: 25,
    dayStart: '08:30',
    dayEnd: '21:00',
    busyEvents: [{ day: 1, start: '09:00', end: '11:00', title: 'ALGO', location: 'campus', campus: 'Solbosch' }],
  },
  'fr'
);
assert.ok(frPersonal.fixedBlocks.some((b) => b.title === 'Trajet vers Solbosch'), 'Expected French commute title');

const frFixed = makeFixedBlocks('2027-01-04', 'normal', [], 'blocus', 'fr');
assert.ok(frFixed.some((b) => b.title === 'Pause déjeuner'), 'Expected French meal title');

const frExam = buildExamDayBlocks(
  '2027-01-12',
  { courseId: 'cs101', courseCode: 'CS101', isOral: false, timeStart: '09:00', timeEnd: '12:00', room: 'A101', format: 'Written' },
  [],
  'fr'
);
assert.equal(frExam[0].title, 'Examen CS101');

for (const day of frPlan.days) {
  const texts = [
    day.adaptiveNote ?? '',
    ...day.blocks.flatMap((b) => [b.title, b.subtitle ?? '', b.adaptiveReason ?? '']),
  ];
  for (const s of texts) {
    assert.ok(!/\bIA\b/.test(s) && !/employé IA/i.test(s), `Forbidden term in French schedule output: ${s}`);
  }
}

console.log(`PASS i18n (${enKeys.length} keys + French planner/schedule output verified across en and fr)`);
