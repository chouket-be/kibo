import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import type { PersonalScheduleConfig } from '../src/term.config';
import type { Chapter, CourseMeta } from '../src/types/course';
import type { DailySchedule, ScheduleBlock } from '../src/types/schedule';
import { parseIcsToBusyEvents } from '../src/utils/icsParser';
import { validateImportJson } from '../src/utils/importValidation';
import { chapterMastery, isErrorDue, isOpenError, nextQuizResult } from '../src/utils/mastery';
import { buildPlan, PlannerState, StudyPlan } from '../src/utils/planner';
import { buildExamDayBlocks, computePersonalDay, enumerateDates } from '../src/utils/scheduleEngine';
import { computeNextSm2, previewIntervals } from '../src/utils/sm2';
import type { Sm2State } from '../src/store/state';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HOUR_MS = 3600_000;
const MIN_MS = 60_000;

let passed = 0;
let failed = 0;
const failures: { name: string; message: string }[] = [];
const timings: { name: string; ms: number }[] = [];

function test(name: string, fn: () => void) {
  const t0 = performance.now();
  try {
    fn();
    const ms = performance.now() - t0;
    timings.push({ name, ms });
    passed++;
    console.log(`PASS (${ms.toFixed(1)}ms) ${name}`);
  } catch (err) {
    const ms = performance.now() - t0;
    timings.push({ name, ms });
    failed++;
    const message = err instanceof Error ? err.message : String(err);
    failures.push({ name, message });
    console.error(`FAIL (${ms.toFixed(1)}ms) ${name}\n  -> ${message}`);
    process.exitCode = 1;
  }
}

function emptyState(): PlannerState {
  return {
    readSections: {},
    quizResults: {},
    exercisesDone: {},
    exerciseGrades: {},
    sm2Cards: {},
    dayFeedbacks: {},
    activity: {},
    dayPlans: {},
    dayModes: {},
    pins: {},
  };
}

function makeChapter(
  courseId: string,
  id: string,
  num: number,
  opts: {
    sections?: number;
    quiz?: number;
    flashcards?: number;
    exercises?: number;
    estimatedMinutes?: number;
    weight?: number;
  } = {}
): Chapter {
  const sectionsCount = opts.sections ?? 2;
  const quizCount = opts.quiz ?? 2;
  const flashcardsCount = opts.flashcards ?? 2;
  const exercisesCount = opts.exercises ?? 1;

  return {
    id,
    courseId,
    num,
    title: `${courseId.toUpperCase()} Ch ${num}`,
    sources: [`Lecture ${num}.pdf`],
    summary: `Summary for chapter ${num}`,
    estimatedMinutes: opts.estimatedMinutes ?? 45,
    ...(opts.weight !== undefined ? { weight: opts.weight } : {}),
    sections: Array.from({ length: sectionsCount }, (_, i) => ({
      id: `s${i + 1}`,
      title: `Section ${i + 1}`,
      markdown: `Content for section ${i + 1}.`,
    })),
    glossary: [],
    flashcards: Array.from({ length: flashcardsCount }, (_, i) => ({
      id: `fc${i + 1}`,
      q: `Q${i + 1}?`,
      a: `A${i + 1}.`,
    })),
    quiz: Array.from({ length: quizCount }, (_, i) => ({
      id: `q${i + 1}`,
      type: 'tf' as const,
      q: `Statement ${i + 1}?`,
      answer: true,
      explain: `Because ${i + 1}.`,
    })),
    exercises: Array.from({ length: exercisesCount }, (_, i) => ({
      id: `ex${i + 1}`,
      title: `Exercise ${i + 1}`,
      source: 'TD1',
      difficulty: 'easy' as const,
      statement: `Solve ${i + 1}.`,
      hints: [],
      solution: `Solution ${i + 1}.`,
    })),
  };
}

function makeCourse(
  id: string,
  code: string,
  examDateIso: string,
  chapters: Chapter[],
  opts: { timeLabel?: string; format?: 'Written' | 'Oral' } = {}
): CourseMeta {
  return {
    id,
    code,
    title: `${code} Course`,
    shortTitle: code,
    professor: 'Prof. Stress',
    colorVar: 'var(--c1)',
    softColorVar: 'var(--c1-soft)',
    exam: {
      dateIso: examDateIso,
      dateLabel: examDateIso,
      timeLabel: opts.timeLabel ?? '09:00 – 11:00',
      durationLabel: '2h',
      format: opts.format ?? 'Written',
      room: 'Room A.01',
      conditions: 'Closed book',
      weightSummary: '100%',
    },
    professorAdviceMarkdown: 'Focus on fundamentals.',
    plannedChapters: [],
    chapters,
  };
}

function blocksOverlap(a: ScheduleBlock, b: ScheduleBlock): boolean {
  return a.start < b.end && b.start < a.end;
}

function assertValidClock(value: string, label: string) {
  assert.match(value, TIME_RE, `${label}: invalid clock "${value}"`);
}

function assertPlanIntegrity(plan: StudyPlan, label: string) {
  for (const c of plan.courses) {
    assert.ok(Number.isFinite(c.level), `${label}: course ${c.courseId} level is not finite (${c.level})`);
    assert.ok(Number.isFinite(c.projected), `${label}: course ${c.courseId} projected is not finite (${c.projected})`);
    assert.ok(Number.isFinite(c.daysLeft), `${label}: course ${c.courseId} daysLeft is not finite (${c.daysLeft})`);
    assert.ok(Number.isFinite(c.needMin), `${label}: course ${c.courseId} needMin is not finite (${c.needMin})`);
    assert.ok(Number.isFinite(c.plannedMin), `${label}: course ${c.courseId} plannedMin is not finite (${c.plannedMin})`);
  }
  for (const ch of plan.chapters) {
    assert.ok(Number.isFinite(ch.mastery.level), `${label}: chapter ${ch.key} mastery.level is not finite`);
    assert.ok(Number.isFinite(ch.projected), `${label}: chapter ${ch.key} projected is not finite`);
  }
  for (const day of plan.days) {
    assert.ok(Number.isFinite(day.dayIndex), `${label}: day ${day.date} dayIndex is not finite`);
    assert.ok(Number.isFinite(day.totalDays), `${label}: day ${day.date} totalDays is not finite`);
    for (const b of day.blocks) {
      assertValidClock(b.start, `${label} ${day.date} ${b.id}.start`);
      assertValidClock(b.end, `${label} ${day.date} ${b.id}.end`);
      assert.ok(Number.isFinite(b.durationMin), `${label} ${day.date} ${b.id}.durationMin not finite`);
      assert.ok(b.durationMin >= 0, `${label} ${day.date} ${b.id}.durationMin negative (${b.durationMin})`);
      assert.ok(b.start <= b.end, `${label} ${day.date} ${b.id}: start ${b.start} > end ${b.end}`);
    }
  }
}

function assertNoStudyFixedOverlap(days: DailySchedule[], label: string) {
  for (const day of days) {
    const studies = day.blocks.filter((b) => b.kind === 'study');
    const fixed = day.blocks.filter((b) => b.kind === 'class' || b.kind === 'commute' || b.kind === 'meal');
    for (const s of studies) {
      for (const f of fixed) {
        assert.ok(
          !blocksOverlap(s, f),
          `${label} ${day.date}: study ${s.start}-${s.end} overlaps ${f.kind} "${f.title}" ${f.start}-${f.end}`
        );
      }
    }
  }
}

const totalStart = performance.now();

/* ============================================================================
 * 1. PLANNER EXTREME SHAPES
 * ============================================================================ */

test('planner: 1-day panic blocus (start === end, exam next day)', () => {
  const course = makeCourse('panic', 'PNC101', '2027-01-11T09:00:00+01:00', [
    makeChapter('panic', 'ch1', 1),
    makeChapter('panic', 'ch2', 2),
  ]);
  const plan = buildPlan([course], emptyState(), +new Date('2027-01-10T07:30:00'), {
    period: { start: '2027-01-10', end: '2027-01-10', label: 'Panic' },
    schedulePreset: 'blocus',
  });
  assertPlanIntegrity(plan, '1-day panic');
  assert.equal(plan.days.length, 1);
  assert.equal(plan.days[0].date, '2027-01-10');
  assert.equal(plan.days[0].isExamDay, false);
  const studyBlocks = plan.days[0].blocks.filter((b) => b.kind === 'study');
  assert.ok(studyBlocks.length >= 1, 'Expected at least 1 study block on panic day');
  assert.equal(plan.courses[0].daysLeft, 1);
  assert.ok(plan.courses[0].plannedMin > 0);
});

test('planner: 120-day semester with 1 course / 1 chapter (no daily spam, no NaN, < 500ms)', () => {
  const course = makeCourse('long', 'LNG101', '2027-05-01T09:00:00+02:00', [
    makeChapter('long', 'ch1', 1),
  ]);
  const t0 = performance.now();
  const plan = buildPlan([course], emptyState(), +new Date('2026-12-31T20:00:00'), {
    period: { start: '2027-01-01', end: '2027-04-30', label: '120-day semester' },
    schedulePreset: 'semester',
  });
  const elapsed = performance.now() - t0;

  assertPlanIntegrity(plan, '120-day semester');
  assert.equal(plan.days.length, 120);
  assert.ok(elapsed < 500, `Expected buildPlan < 500ms for 120 days, took ${elapsed.toFixed(1)}ms`);

  const studyCount = plan.days.reduce(
    (sum, d) => sum + d.blocks.filter((b) => b.kind === 'study' && b.courseId === 'long').length,
    0
  );
  // Spaced repetition should cap sessions far below daily spam (at most ~1/week once mastered)
  assert.ok(studyCount > 0 && studyCount <= 40, `Expected spaced sessions (1..40) across 120 days, got ${studyCount}`);
  const daysWithMultiple = plan.days.filter((d) => d.blocks.filter((b) => b.kind === 'study').length > 1).length;
  assert.equal(daysWithMultiple, 0, 'Single chapter should not be scheduled twice on the same day');
});

test('planner: 6 courses / 60 chapters + 0-chapter course, 2 same-day exams, 1 TBA exam', () => {
  const courses: CourseMeta[] = [
    makeCourse('c1', 'C101', '2027-01-10T09:00:00+01:00', Array.from({ length: 10 }, (_, i) => makeChapter('c1', `ch${i + 1}`, i + 1)), {
      timeLabel: '09:00 – 11:00',
    }),
    makeCourse('c2', 'C102', '2027-01-10T14:00:00+01:00', Array.from({ length: 10 }, (_, i) => makeChapter('c2', `ch${i + 1}`, i + 1)), {
      timeLabel: '14:00 – 16:00',
    }),
    makeCourse('c3', 'C103', '2027-01-15T09:00:00+01:00', Array.from({ length: 10 }, (_, i) => makeChapter('c3', `ch${i + 1}`, i + 1))),
    makeCourse('c4', 'C104', '2027-01-20T09:00:00+01:00', Array.from({ length: 10 }, (_, i) => makeChapter('c4', `ch${i + 1}`, i + 1))),
    makeCourse('c5', 'C105', '2027-01-25T09:00:00+01:00', Array.from({ length: 10 }, (_, i) => makeChapter('c5', `ch${i + 1}`, i + 1))),
    makeCourse('c6', 'C106', 'TBA', Array.from({ length: 10 }, (_, i) => makeChapter('c6', `ch${i + 1}`, i + 1))),
    makeCourse('empty', 'EMP000', '2027-01-18T09:00:00+01:00', []),
  ];

  const plan = buildPlan(courses, emptyState(), +new Date('2027-01-01T08:00:00'), {
    period: { start: '2027-01-01', end: '2027-01-28', label: 'Heavy term' },
    schedulePreset: 'blocus',
  });

  assertPlanIntegrity(plan, '6 courses / 60 chapters');
  assert.equal(plan.chapters.length, 60);

  // Two same-day exams rendered
  const jan10 = plan.days.find((d) => d.date === '2027-01-10')!;
  assert.equal(jan10.isExamDay, true);
  const examBlocks = jan10.blocks.filter((b) => b.kind === 'exam');
  assert.equal(examBlocks.length, 2, 'Both same-day exams must be rendered');
  assert.deepEqual(
    examBlocks.map((b) => b.courseId),
    ['c1', 'c2']
  );

  // TBA exam falls back to period.end without creating an exam day
  assert.ok(plan.days.some((d) => d.blocks.some((b) => b.kind === 'study' && b.courseId === 'c6')));

  // 0-chapter course status 'on-track' and level === 0
  const emptyOutlook = plan.courses.find((c) => c.courseId === 'empty')!;
  assert.equal(emptyOutlook.status, 'on-track');
  assert.equal(emptyOutlook.level, 0);
  assert.equal(emptyOutlook.projected, 0);
  assert.equal(emptyOutlook.needMin, 0);
  assert.equal(emptyOutlook.plannedMin, 0);

  // No study block after its course's exam date
  for (const c of courses) {
    if (c.exam.dateIso === 'TBA') continue;
    const examDate = c.exam.dateIso.slice(0, 10);
    for (const day of plan.days) {
      if (day.date > examDate) {
        assert.ok(
          !day.blocks.some((b) => b.kind === 'study' && b.courseId === c.id),
          `Scheduled ${c.id} on ${day.date} after exam ${examDate}`
        );
      }
    }
  }
});

test('planner: all days marked rest (zero study blocks, no NaN)', () => {
  const course = makeCourse('rested', 'RST101', '2027-01-20T09:00:00+01:00', [makeChapter('rested', 'ch1', 1)]);
  const state = emptyState();
  for (const d of enumerateDates('2027-01-01', '2027-01-14')) state.dayModes[d] = 'rest';

  const plan = buildPlan([course], state, +new Date('2026-12-31T20:00:00'), {
    period: { start: '2027-01-01', end: '2027-01-14', label: 'All rest' },
    schedulePreset: 'blocus',
  });
  assertPlanIntegrity(plan, 'all rest');
  const studyTotal = plan.days.reduce((sum, d) => sum + d.blocks.filter((b) => b.kind === 'study').length, 0);
  assert.equal(studyTotal, 0);
  assert.equal(plan.courses[0].plannedMin, 0);
});

test('planner: all exams in the past (status === done, no study blocks)', () => {
  const courses = [
    makeCourse('past1', 'PST101', '2026-12-10T09:00:00+01:00', [makeChapter('past1', 'ch1', 1)]),
    makeCourse('past2', 'PST102', '2026-12-20T14:00:00+01:00', [makeChapter('past2', 'ch1', 1)]),
  ];
  const plan = buildPlan(courses, emptyState(), +new Date('2027-01-05T10:00:00'), {
    period: { start: '2027-01-01', end: '2027-01-10', label: 'After exams' },
    schedulePreset: 'blocus',
  });
  assertPlanIntegrity(plan, 'all past exams');
  for (const c of plan.courses) {
    assert.equal(c.status, 'done', `Expected ${c.courseId} status === 'done', got '${c.status}'`);
    assert.ok(c.daysLeft < 0);
    assert.equal(c.plannedMin, 0);
  }
  const studyTotal = plan.days.reduce((sum, d) => sum + d.blocks.filter((b) => b.kind === 'study').length, 0);
  assert.equal(studyTotal, 0);
});

/* ============================================================================
 * 2. PERSONAL TIMETABLE + COMMUTE TORTURE TESTS
 * ============================================================================ */

const baseCourseForPersonal = () => [
  makeCourse('pers', 'PRS101', '2027-01-20T09:00:00+01:00', [
    makeChapter('pers', 'ch1', 1),
    makeChapter('pers', 'ch2', 2),
    makeChapter('pers', 'ch3', 3),
    makeChapter('pers', 'ch4', 4),
  ]),
];

test('personal: clustered close campus classes (09:00-11:00 + 11:30-13:00, commute 30m -> 2 commute blocks)', () => {
  const plan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Clustered' }, // Mon
    personalSchedule: {
      commuteMin: 30,
      dayStart: '08:00',
      dayEnd: '21:30',
      blockMin: 90,
      breakMin: 15,
      busyEvents: [
        { day: 1, start: '09:00', end: '11:00', title: 'Class A', location: 'campus' },
        { day: 1, start: '11:30', end: '13:00', title: 'Class B', location: 'campus' },
      ],
    },
  });
  assertPlanIntegrity(plan, 'clustered campus');
  const commutes = plan.days[0].blocks.filter((b) => b.kind === 'commute');
  assert.equal(commutes.length, 2);
  assert.equal(commutes[0].start, '08:30');
  assert.equal(commutes[0].end, '09:00');
  assert.equal(commutes[1].start, '13:00');
  assert.equal(commutes[1].end, '13:30');
  assertNoStudyFixedOverlap(plan.days, 'clustered campus');
});

test('personal: same campus 5h gap emits 0 mid-day commute, different campuses emit 1 direct transfer', () => {
  const samePlan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Same campus 5h gap' },
    personalSchedule: {
      commuteMin: 30,
      dayStart: '07:30',
      dayEnd: '21:30',
      blockMin: 90,
      breakMin: 15,
      busyEvents: [
        { day: 1, start: '08:30', end: '10:00', title: 'Morning Lecture', location: 'campus', campus: 'ULB Solbosch' },
        { day: 1, start: '15:00', end: '17:00', title: 'Afternoon Lab', location: 'campus', campus: 'ULB Solbosch' },
      ],
    },
  });
  assertPlanIntegrity(samePlan, 'same campus 5h gap');
  const sameCommutes = samePlan.days[0].blocks.filter((b) => b.kind === 'commute');
  assert.equal(sameCommutes.length, 2);
  assert.deepEqual(sameCommutes.map((c) => `${c.start}-${c.end}`), ['08:00-08:30', '17:00-17:30']);

  const diffPlan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Inter-campus' },
    personalSchedule: {
      commuteMin: 30,
      commuteByCampus: { 'ULB Solbosch': 25, 'ULB Erasme': 40 },
      campusTransfers: { 'ULB Solbosch->ULB Erasme': 35 },
      dayStart: '07:30',
      dayEnd: '21:30',
      blockMin: 90,
      breakMin: 15,
      busyEvents: [
        { day: 1, start: '08:30', end: '10:00', title: 'Morning Solbosch', location: 'campus', campus: 'ULB Solbosch' },
        { day: 1, start: '15:00', end: '17:00', title: 'Afternoon Erasme', location: 'campus', campus: 'ULB Erasme' },
      ],
    },
  });
  assertPlanIntegrity(diffPlan, 'inter-campus');
  const diffCommutes = diffPlan.days[0].blocks.filter((b) => b.kind === 'commute');
  assert.equal(diffCommutes.length, 3);
  assert.deepEqual(diffCommutes.map((c) => `${c.start}-${c.end}`), ['08:05-08:30', '14:25-15:00', '17:00-17:40']);
  assertNoStudyFixedOverlap(samePlan.days, 'same campus 5h gap');
  assertNoStudyFixedOverlap(diffPlan.days, 'inter-campus');
});

test('personal: a Sunday exam keeps the work shift and skips warmup when no study slot fits', () => {
  const date = '2027-01-24';
  const courses = [makeCourse('job', 'JOB101', date, [
    makeChapter('job', 'ch1', 1),
    makeChapter('job', 'ch2', 2),
  ], { timeLabel: '16:30 – 18:30' })];
  const { days: [{ blocks }] } = buildPlan(courses, emptyState(), +new Date('2027-01-23T12:00:00'), {
    period: { start: date, end: date, label: 'Sunday exam' },
    personalSchedule: {
      dayStart: '10:00',
      dayEnd: '20:30',
      commuteMin: 0,
      meals: [{ start: '18:00', end: '19:00', title: 'Dinner' }],
      busyEvents: [{ day: 7, start: '10:00', end: '16:00', title: 'Work shift', location: 'other' }],
    },
  });
  assert.deepEqual(blocks.filter((b) => b.kind === 'study'), []);
  assert.deepEqual(blocks.filter((b) => b.kind === 'class' || b.kind === 'exam').map((b) => [b.kind, b.start, b.end]), [
    ['class', '10:00', '16:00'],
    ['exam', '16:30', '18:30'],
  ]);
  assert.ok(!blocks.some((b) => b.kind === 'meal'));
});

test('personal: exam warmup fits before campus travel and leaves the transition clear', () => {
  const date = '2027-01-24';
  const courses = [makeCourse('travel', 'TRV101', date, [
    makeChapter('travel', 'ch1', 1),
    makeChapter('travel', 'ch2', 2),
  ], { timeLabel: '16:30 – 18:30' })];
  const worked = emptyState();
  for (const id of ['ch1', 'ch2']) worked.readSections[`travel:${id}:s1`] = true;
  const { days } = buildPlan(courses, worked, +new Date('2027-01-23T12:00:00'), {
    period: { start: date, end: date, label: 'Campus exam day' },
    personalSchedule: {
      dayStart: '09:00',
      dayEnd: '13:00',
      commuteMin: 10,
      commuteByCampus: { North: 40 },
      transitionMin: 10,
      busyEvents: [{ day: date, start: '11:10', end: '12:00', title: 'Campus appointment', location: 'campus', campus: 'North' }],
    },
  });
  assertNoStudyFixedOverlap(days, 'exam travel');
  const blocks = days[0].blocks;
  assert.deepEqual(blocks.filter((b) => b.kind === 'study').map((b) => [b.purpose, b.start, b.end]), [
    ['exam-warmup', '09:00', '10:20'],
  ]);
  assert.deepEqual(blocks.filter((b) => b.kind === 'commute').map((b) => [b.start, b.end]), [
    ['10:30', '11:10'],
    ['12:00', '12:40'],
    ['15:50', '16:30'],
  ]);
});

test('personal: multiple exams and fixed events stay put while flexible blocks avoid them', () => {
  const date = '2027-01-24';
  const courses = [
    makeCourse('first', 'FST101', date, [], { timeLabel: '09:00 – 13:00' }),
    makeCourse('second', 'SND101', date, [], { timeLabel: '10:00 – 11:00' }),
  ];
  const { days: [{ blocks }] } = buildPlan(courses, emptyState(), +new Date('2027-01-23T12:00:00'), {
    period: { start: date, end: date, label: 'Two exams' },
    personalSchedule: {
      dayStart: '08:00',
      dayEnd: '13:30',
      commuteMin: 30,
      busyEvents: [{ day: date, start: '13:20', end: '14:00', title: 'Campus appointment', location: 'campus' }],
    },
  });
  assert.deepEqual(blocks.filter((b) => b.kind === 'exam' || b.kind === 'class').map((b) => [b.courseId ?? b.kind, b.start, b.end]), [
    ['first', '09:00', '13:00'],
    ['second', '10:00', '11:00'],
    ['class', '13:20', '14:00'],
  ]);
  for (const [i, block] of blocks.entries()) {
    if (block.kind === 'exam' || block.kind === 'class') continue;
    assert.ok(blocks.every((other, j) => i === j || !blocksOverlap(block, other)), `${block.id} overlaps another block`);
  }
  assert.deepEqual(blocks.filter((b) => b.kind === 'commute').map((b) => [b.start, b.end]), [
    ['08:30', '09:00'],
    ['13:00', '13:20'],
    ['14:00', '14:30'],
  ]);
  assert.deepEqual(blocks.filter((b) => b.kind === 'checkin').map((b) => [b.start, b.end]), [['14:30', '14:45']]);
});

test('personal: check-in follows late study, including exact adjacency and no room at midnight', () => {
  for (const [dayStart, dayEnd, studyEnd, checkinStart] of [
    ['19:10', '20:30', '20:30', '20:30'],
    ['19:10', '20:45', '20:30', '20:30'],
    ['22:39', '23:59', '23:59', undefined],
  ] as const) {
    const { days: [{ blocks }] } = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
      period: { start: '2027-01-04', end: '2027-01-04', label: 'Late study' },
      personalSchedule: { dayStart, dayEnd, commuteMin: 0, maxDailyStudyMin: 80, busyEvents: [] },
    });
    assert.deepEqual(blocks.filter((b) => b.kind === 'study').map((b) => [b.start, b.end]), [[dayStart, studyEnd]]);
    assert.equal(blocks.find((b) => b.kind === 'checkin')?.start, checkinStart);
  }
});

test('personal: very late event 22:30-23:55 with dayEnd 21:30 -> check-in never overlaps and end <= 23:59', () => {
  const plan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Very late' },
    personalSchedule: {
      commuteMin: 0,
      dayStart: '08:00',
      dayEnd: '21:30',
      busyEvents: [{ day: 1, start: '22:30', end: '23:55', title: 'Late Rehearsal', location: 'other' }],
    },
  });
  assertPlanIntegrity(plan, 'very late event');
  const day = plan.days[0];
  const checkin = day.blocks.find((b) => b.kind === 'checkin');
  const lateEv = day.blocks.find((b) => b.kind === 'class' && b.title === 'Late Rehearsal')!;
  assert.ok(checkin, 'Expected check-in block');
  assert.ok(checkin.end <= '23:59', `Expected check-in end <= 23:59, got ${checkin.end}`);
  assert.ok(
    !blocksOverlap(checkin, lateEv),
    `Check-in ${checkin.start}-${checkin.end} overlaps late event ${lateEv.start}-${lateEv.end}`
  );
  assertNoStudyFixedOverlap(plan.days, 'very late event');
});

test('personal: commuteMin 0 emits 0 commute blocks', () => {
  const plan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Zero commute' },
    personalSchedule: {
      commuteMin: 0,
      dayStart: '08:00',
      dayEnd: '21:30',
      busyEvents: [
        { day: 1, start: '09:00', end: '11:00', title: 'Campus Lecture', location: 'campus' },
        { day: 1, start: '14:00', end: '16:00', title: 'Campus Lab', location: 'campus' },
      ],
    },
  });
  assertPlanIntegrity(plan, 'commute 0');
  assert.equal(plan.days[0].blocks.filter((b) => b.kind === 'commute').length, 0);
  assertNoStudyFixedOverlap(plan.days, 'commute 0');
});

test('personal: commuteMin 120 clamps early and late commutes safely to 00:00..23:59', () => {
  const plan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Long commute' },
    personalSchedule: {
      commuteMin: 120,
      dayStart: '08:00',
      dayEnd: '21:30',
      busyEvents: [
        { day: 1, start: '00:30', end: '01:30', title: 'Night Watch', location: 'campus' },
        { day: 1, start: '23:00', end: '23:45', title: 'Late Lab', location: 'campus' },
      ],
    },
  });
  assertPlanIntegrity(plan, 'commute 120');
  const commutes = plan.days[0].blocks.filter((b) => b.kind === 'commute');
  assert.ok(commutes.length === 2, `Expected 2 commute blocks (same campus stay), got ${commutes.length}`);
  assert.equal(commutes[0].start, '00:00');
  assert.equal(commutes[0].durationMin, 30);
  assert.equal(commutes[commutes.length - 1].end, '23:59');
  assert.equal(commutes[commutes.length - 1].durationMin, 14);
  assertNoStudyFixedOverlap(plan.days, 'commute 120');
});

test('personal: maxDailyStudyMin 90 cap honored on normal day', () => {
  const plan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-06', label: 'Cap 90' },
    personalSchedule: {
      commuteMin: 0,
      dayStart: '08:00',
      dayEnd: '21:30',
      blockMin: 90,
      breakMin: 15,
      maxDailyStudyMin: 90,
      busyEvents: [],
    },
  });
  assertPlanIntegrity(plan, 'cap 90');
  for (const day of plan.days) {
    const studyMin = day.blocks.filter((b) => b.kind === 'study').reduce((sum, b) => sum + b.durationMin, 0);
    assert.ok(studyMin <= 90, `${day.date}: expected studyMin <= 90, got ${studyMin}`);
    assert.ok(studyMin > 0, `${day.date}: expected some study time`);
  }
});

test('personal: [edge-audit] maxDailyStudyMin 90 honored even with single 115m free window', () => {
  const plan = buildPlan(baseCourseForPersonal(), emptyState(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Tight cap 90' },
    personalSchedule: {
      commuteMin: 0,
      dayStart: '08:00',
      dayEnd: '09:55', // 115m free window triggers `rem <= blockMin + breakMin + 20` -> 105m slot
      blockMin: 90,
      breakMin: 15,
      maxDailyStudyMin: 90,
      busyEvents: [],
    },
  });
  const studyMin = plan.days[0].blocks.filter((b) => b.kind === 'study').reduce((sum, b) => sum + b.durationMin, 0);
  assert.ok(studyMin <= 90, `Expected studyMin <= 90 even in 115m window, got ${studyMin}`);
});

test('personal: zero overlap between study and class/commute/meal across multi-day torture schedule', () => {
  const ps: PersonalScheduleConfig = {
    commuteMin: 45,
    dayStart: '07:00',
    dayEnd: '22:00',
    blockMin: 60,
    breakMin: 15,
    restWeekdays: [7],
    meals: [
      { start: '12:00', end: '13:00', title: 'Lunch' },
      { start: '19:00', end: '20:00', title: 'Dinner' },
    ],
    busyEvents: [
      { day: 1, start: '08:30', end: '10:30', title: 'Lecture 1', location: 'campus' },
      { day: 1, start: '10:45', end: '12:15', title: 'Lecture 2 (overlaps lunch)', location: 'campus' },
      { day: 1, start: '18:00', end: '19:30', title: 'Online seminar', location: 'home' },
      { day: 2, start: '09:00', end: '11:00', title: 'Morning campus', location: 'campus' },
      { day: 2, start: '16:00', end: '18:00', title: 'Evening campus', location: 'campus' },
      { day: 3, start: '00:00', end: '08:00', title: 'Overnight shift', location: 'other' },
      { day: 3, start: '13:00', end: '13:30', title: 'Quick meeting', location: 'campus' },
      { day: '2027-01-08', start: '11:00', end: '15:00', title: 'Friday workshop', location: 'campus' },
    ],
  };
  const state = emptyState();
  state.dayModes['2027-01-09'] = 'light';
  const plan = buildPlan(baseCourseForPersonal(), state, +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-10', label: 'Torture week' },
    personalSchedule: ps,
  });
  assertPlanIntegrity(plan, 'torture week');
  assertNoStudyFixedOverlap(plan.days, 'torture week');
  // Sunday (restWeekday 7) must have zero study blocks
  const sunday = plan.days.find((d) => d.date === '2027-01-10')!;
  assert.equal(sunday.blocks.filter((b) => b.kind === 'study').length, 0);
});

/* ============================================================================
 * 3. SM-2 & MASTERY INVARIANTS
 * ============================================================================ */

test('sm2: 20 consecutive Again (1) ratings keep ease >= 1.3, interval === 0, finite numbers', () => {
  let card: Sm2State | undefined;
  let now = Date.UTC(2027, 0, 1, 10, 0, 0);
  for (let i = 0; i < 20; i++) {
    card = computeNextSm2(card, 1, now);
    assert.ok(Number.isFinite(card.ease), `step ${i}: ease not finite`);
    assert.ok(card.ease >= 1.3, `step ${i}: ease ${card.ease} < 1.3`);
    assert.equal(card.interval, 0, `step ${i}: interval must be 0`);
    assert.equal(card.reps, 0, `step ${i}: reps must be 0`);
    assert.equal(card.lapses, i + 1);
    assert.ok(Number.isFinite(card.due) && card.due > now);
    now += 10 * MIN_MS;
  }
});

test('sm2: 20 consecutive Easy (4) ratings stay finite and strictly monotonic in interval', () => {
  let card: Sm2State | undefined;
  let prevInterval = -1;
  let now = Date.UTC(2027, 0, 1, 10, 0, 0);
  for (let i = 0; i < 20; i++) {
    card = computeNextSm2(card, 4, now);
    assert.ok(Number.isFinite(card.interval), `step ${i}: interval not finite`);
    assert.ok(Number.isFinite(card.ease), `step ${i}: ease not finite`);
    assert.ok(Number.isFinite(card.due), `step ${i}: due not finite`);
    assert.ok(
      card.interval > prevInterval,
      `step ${i}: expected interval ${card.interval} > prev ${prevInterval}`
    );
    assert.equal(card.reps, i + 1);
    assert.equal(card.lapses, 0);
    prevInterval = card.interval;
    now += card.interval * 24 * HOUR_MS;
  }
  const labels = previewIntervals(card);
  for (const k of [1, 2, 3, 4] as const) {
    assert.ok(labels[k].length > 0 && !labels[k].includes('NaN') && !labels[k].includes('Infinity'));
  }
});

test('mastery: chapter with 0 exercises + 0 flashcards reaches 100 when sections read + quiz right on attempt 1', () => {
  const ch = makeChapter('m1', 'ch1', 1, { sections: 3, quiz: 4, flashcards: 0, exercises: 0 });
  const now = +new Date('2027-01-10T12:00:00');
  const state = emptyState();
  for (const s of ch.sections) state.readSections[`m1:ch1:${s.id}`] = true;
  for (const q of ch.quiz) state.quizResults[`m1:ch1:${q.id}`] = nextQuizResult(undefined, true, now);

  const m = chapterMastery(ch, state, now);
  assert.equal(m.level, 100, `Expected mastery 100, got ${m.level}`);
  assert.equal(m.quizAccuracy, 100);
  assert.equal(m.openErrors, 0);
});

test('mastery: error notebook 12h boundary (11h59m stays open, 12h01m closes)', () => {
  const t0 = Date.UTC(2027, 0, 10, 8, 0, 0);
  const missed = nextQuizResult(undefined, false, t0);
  assert.equal(isOpenError(missed), true);
  assert.equal(missed.missedAt, t0);

  const tooEarly = nextQuizResult(missed, true, t0 + 11 * HOUR_MS + 59 * MIN_MS);
  assert.equal(isOpenError(tooEarly), true, 'Correct answer at 11h59m must keep error open');
  assert.equal(tooEarly.missedAt, t0);
  assert.equal(isErrorDue(tooEarly, t0 + 11 * HOUR_MS + 59 * MIN_MS), false);

  const afterBoundary = nextQuizResult(missed, true, t0 + 12 * HOUR_MS + 1 * MIN_MS);
  assert.equal(isOpenError(afterBoundary), false, 'Correct answer at 12h01m must close error');
  assert.equal(afterBoundary.missedAt, undefined);
  assert.equal(isErrorDue(afterBoundary, t0 + 12 * HOUR_MS + 1 * MIN_MS), false);
});

/* ============================================================================
 * 4. ICS & IMPORT EDGE CASES
 * ============================================================================ */

test('ics: empty calendar returns 0 events and 0 skipped', () => {
  const res = parseIcsToBusyEvents('BEGIN:VCALENDAR\r\nEND:VCALENDAR');
  assert.deepEqual(res, { events: [], skippedAllDay: 0 });
});

test('ics: malformed DTSTART values do not crash', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:not-a-date',
    'DTEND:also-bad',
    'SUMMARY:Garbage 1',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART:',
    'DTEND:20270104T110000',
    'SUMMARY:Empty DTSTART',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART:20270104T090000',
    'DTEND:not-a-date',
    'SUMMARY:Bad DTEND',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics);
  assert.equal(res.events.length, 0);
  assert.equal(res.skippedAllDay, 1);
});

test('ics: [edge-audit] impossible calendar date 20271399T999999 is rejected rather than rolled over', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20271399T999999',
    'DURATION:PT45M',
    'SUMMARY:Impossible Date',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics);
  assert.equal(
    res.events.length,
    0,
    `Expected impossible date to be rejected, got ${JSON.stringify(res.events)}`
  );
});

test('ics: DURATION:PT45M computes correct end time', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20270104T090000',
    'DURATION:PT45M',
    'SUMMARY:Short Seminar',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART:20270104T233000',
    'DURATION:PT45M',
    'SUMMARY:Midnight Wrap',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-01-10' });
  // First event parses to 09:00-09:45; midnight-crossing event is clamped to 23:59 instead of dropped
  assert.equal(res.events.length, 2);
  assert.equal(res.events[0].start, '09:00');
  assert.equal(res.events[0].end, '09:45');
  assert.equal(res.events[1].start, '23:30');
  assert.equal(res.events[1].end, '23:59');
});

test('ics: comma-separated EXDATE skips all listed dates', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20270104T090000',
    'DTEND:20270104T110000',
    'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270125',
    'EXDATE:20270111T090000,20270118T090000',
    'SUMMARY:Weekly Course',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-01-31' });
  assert.deepEqual(
    res.events.map((e) => e.day),
    ['2027-01-04', '2027-01-25']
  );
});

test('ics: date-only UNTIL=20270112 caps recurring weekly events inclusively', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20270105T100000',
    'DTEND:20270105T120000',
    'RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270112',
    'SUMMARY:Tuesday Lab',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-01-31' });
  assert.deepEqual(
    res.events.map((e) => e.day),
    ['2027-01-05', '2027-01-12']
  );
});

test('ics: mixed CRLF + LF folded lines unfold cleanly without crash', () => {
  const ics =
    'BEGIN:VCALENDAR\r\n' +
    'BEGIN:VEVENT\n' +
    'DTSTART:20270104T100000\r\n' +
    'DTEND:20270104T113000\n' +
    'SUMMARY:Mixed Line\r\n' +
    '  Ending\n' +
    '\tLecture\\, Vol 2\r\n' +
    'LOCATION:Online\n' +
    '  Room\r\n' +
    'END:VEVENT\r\n' +
    'END:VCALENDAR\n';
  const res = parseIcsToBusyEvents(ics);
  assert.equal(res.events.length, 1);
  assert.equal(res.events[0].title, 'Mixed Line EndingLecture, Vol 2');
  assert.equal(res.events[0].location, 'home');
});

test('import: validateImportJson rejects oversized payload cleanly without throwing', () => {
  // 5 MB string payload
  const huge = JSON.stringify({ kind: 'term-bundle', padding: 'a'.repeat(5 * 1024 * 1024) });
  const res = validateImportJson(huge);
  assert.equal(res.ok, false);
});

test('import: validateImportJson rejects deeply-nested payload cleanly without throwing', () => {
  // 2000 nested objects (likely triggers SyntaxError/RangeError inside JSON.parse, must be caught)
  const deep = '{"a":'.repeat(2000) + '1' + '}'.repeat(2000);
  const res = validateImportJson(deep);
  assert.equal(res.ok, false);

  // 100 nested objects (valid JSON, must still return ok:false cleanly)
  const mid = '{"a":'.repeat(100) + '1' + '}'.repeat(100);
  const resMid = validateImportJson(mid);
  assert.equal(resMid.ok, false);
});

test('import: validateImportJson rejects __proto__ / constructor / prototype payloads cleanly without throwing', () => {
  const payloads = [
    '{"kind":"schedule-bundle","__proto__":{"polluted":true}}',
    '{"kind":"chapter-bundle","courseId":"c1","chapter":{"constructor":{"prototype":{"x":1}}}}',
    '{"kind":"term-bundle","courses":[{"prototype":{"y":2}}]}',
  ];
  for (const p of payloads) {
    const res = validateImportJson(p);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.ok(
        res.errors.some((e) => e.includes('forbidden keys')),
        `Expected forbidden keys error for ${p}, got ${res.errors.join('; ')}`
      );
    }
  }
});

test('import: [edge-audit] __proto__ nested beyond depth 25 is still rejected', () => {
  const nested =
    '{"kind":"chapter-bundle","courseId":"c1","chapter":' +
    '{"x":'.repeat(28) +
    '{"__proto__":{"polluted":true}}' +
    '}'.repeat(28) +
    '}';
  const res = validateImportJson(nested);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.ok(
      res.errors.some((e) => e.includes('forbidden keys')),
      `Expected forbidden keys rejection at depth > 25, got: ${res.errors.join('; ')}`
    );
  }
});

/* ============================================================================
 * 5. AUDIT REGRESSION TESTS (TZID, MIDNIGHT, INTERVAL/COUNT, EXAM DAY, LIGHT CAP)
 * ============================================================================ */

test('ics: TZID=UTC and TZID=Europe/Paris convert cleanly without crashing', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART;TZID=UTC:20270104T120000',
    'DTEND;TZID=UTC:20270104T133000',
    'SUMMARY:UTC Seminar',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;TZID=Europe/Paris:20270104T140000',
    'DTEND;TZID=Europe/Paris:20270104T153000',
    'SUMMARY:Paris Lecture',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;TZID=Invalid/Zone_Name:20270104T160000',
    'DTEND;TZID=Invalid/Zone_Name:20270104T170000',
    'SUMMARY:Fallback Floating',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-01-10' });
  assert.equal(res.events.length, 3);
  const utcEv = res.events.find((e) => e.title === 'UTC Seminar')!;
  const expectedStart = new Date(Date.UTC(2027, 0, 4, 12, 0, 0));
  const expectedHhMm = `${String(expectedStart.getHours()).padStart(2, '0')}:${String(expectedStart.getMinutes()).padStart(2, '0')}`;
  assert.equal(utcEv.start, expectedHhMm);
  const fallbackEv = res.events.find((e) => e.title === 'Fallback Floating')!;
  assert.equal(fallbackEv.start, '16:00');
  assert.equal(fallbackEv.end, '17:00');
});

test('ics: event ending at 00:00 next day is preserved and clamped to 23:59', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20270104T220000',
    'DTEND:20270105T000000',
    'SUMMARY:Late Study Group',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-01-10' });
  assert.equal(res.events.length, 1);
  assert.equal(res.events[0].day, '2027-01-04');
  assert.equal(res.events[0].start, '22:00');
  assert.equal(res.events[0].end, '23:59');
});

test('ics: FREQ=WEEKLY;INTERVAL=2 emits bi-weekly occurrences (skips alternating weeks)', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20270104T090000',
    'DTEND:20270104T110000',
    'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;UNTIL=20270201',
    'SUMMARY:Biweekly Lab',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-02-28' });
  assert.deepEqual(
    res.events.map((e) => e.day),
    ['2027-01-04', '2027-01-18', '2027-02-01']
  );
});

test('ics: FREQ=WEEKLY;COUNT=3 emits exactly 3 occurrences', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20270104T090000',
    'DTEND:20270104T110000',
    'RRULE:FREQ=WEEKLY;COUNT=3',
    'SUMMARY:Three-Week Workshop',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const res = parseIcsToBusyEvents(ics, { periodStart: '2027-01-01', periodEnd: '2027-03-31' });
  assert.deepEqual(
    res.events.map((e) => e.day),
    ['2027-01-04', '2027-01-11', '2027-01-18']
  );
});

test('scheduleEngine: buildExamDayBlocks with 12:30-14:30 exam emits zero inverted or overlapping blocks', () => {
  const blocks = buildExamDayBlocks(
    '2027-01-12',
    {
      courseId: 'c1',
      courseCode: 'CS101',
      isOral: false,
      timeStart: '12:30',
      timeEnd: '14:30',
      room: 'Room B.01',
      format: 'Written (2h)',
    },
    [
      { chapterId: 'ch1', chapterNum: 1, title: 'Warmup 1' },
      { chapterId: 'ch2', chapterNum: 2, title: 'Warmup 2' },
    ]
  );
  assert.ok(blocks.some((b) => b.kind === 'exam' && b.start === '12:30' && b.end === '14:30'));
  for (let i = 0; i < blocks.length; i++) {
    assertValidClock(blocks[i].start, `exam 12:30 ${blocks[i].id}.start`);
    assertValidClock(blocks[i].end, `exam 12:30 ${blocks[i].id}.end`);
    assert.ok(blocks[i].start < blocks[i].end, `Inverted block ${blocks[i].id}: ${blocks[i].start}-${blocks[i].end}`);
    assert.ok(blocks[i].durationMin > 0, `Non-positive duration on ${blocks[i].id}`);
    for (let j = i + 1; j < blocks.length; j++) {
      assert.ok(
        !blocksOverlap(blocks[i], blocks[j]),
        `Overlap between ${blocks[i].id} (${blocks[i].start}-${blocks[i].end}) and ${blocks[j].id} (${blocks[j].start}-${blocks[j].end})`
      );
    }
  }
});

test('scheduleEngine: buildExamDayBlocks with 18:00-20:00 late exam emits zero inverted or overlapping blocks', () => {
  const blocks = buildExamDayBlocks(
    '2027-01-13',
    {
      courseId: 'c2',
      courseCode: 'CS102',
      isOral: false,
      timeStart: '18:00',
      timeEnd: '20:00',
      room: 'Room C.03',
      format: 'Written (2h)',
    },
    [
      { chapterId: 'ch1', chapterNum: 1, title: 'Warmup 1' },
      { chapterId: 'ch2', chapterNum: 2, title: 'Warmup 2' },
    ]
  );
  assert.ok(blocks.some((b) => b.kind === 'exam' && b.start === '18:00' && b.end === '20:00'));
  for (let i = 0; i < blocks.length; i++) {
    assertValidClock(blocks[i].start, `exam 18:00 ${blocks[i].id}.start`);
    assertValidClock(blocks[i].end, `exam 18:00 ${blocks[i].id}.end`);
    assert.ok(blocks[i].start < blocks[i].end, `Inverted block ${blocks[i].id}: ${blocks[i].start}-${blocks[i].end}`);
    assert.ok(blocks[i].durationMin > 0, `Non-positive duration on ${blocks[i].id}`);
    for (let j = i + 1; j < blocks.length; j++) {
      assert.ok(
        !blocksOverlap(blocks[i], blocks[j]),
        `Overlap between ${blocks[i].id} (${blocks[i].start}-${blocks[i].end}) and ${blocks[j].id} (${blocks[j].start}-${blocks[j].end})`
      );
    }
  }
});

test('scheduleEngine: computePersonalDay light day with maxDailyStudyMin 45 keeps total <= 45', () => {
  const { slots } = computePersonalDay('2027-01-04', 'light', {
    commuteMin: 0,
    dayStart: '08:00',
    dayEnd: '20:00',
    blockMin: 90,
    breakMin: 15,
    maxDailyStudyMin: 45,
    busyEvents: [],
  });
  const totalMin = slots.reduce((sum, s) => sum + s.durationMin, 0);
  assert.ok(totalMin <= 45, `Expected light day study minutes <= 45, got ${totalMin}`);
  assert.ok(totalMin > 0, `Expected positive study minutes, got ${totalMin}`);
});

const totalMs = performance.now() - totalStart;
console.log(`\nSummary: ${passed} passed, ${failed} failed, ${passed + failed} total in ${totalMs.toFixed(1)}ms`);
if (failures.length > 0) {
  console.log('\nFailures:');
  for (const f of failures) console.log(`- ${f.name}: ${f.message}`);
}
