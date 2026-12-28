import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { TERM_CONFIG } from '../src/term.config';
import type { CourseMeta } from '../src/types/course';
import { buildPlan, PlannerState } from '../src/utils/planner';
import { addDays, enumerateDates } from '../src/utils/scheduleEngine';

const empty = (): PlannerState => ({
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
});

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

const beforeStart = +new Date(`${addDays(TERM_CONFIG.period.start, -1)}T20:00:00`);
const expectedDays = enumerateDates(TERM_CONFIG.period.start, TERM_CONFIG.period.end).length;

test('generates schedule matching configured period', () => {
  const plan = buildPlan(COURSES, empty(), beforeStart);
  assert.equal(plan.days.length, expectedDays);
  assert.equal(plan.days[0].date, TERM_CONFIG.period.start);
  assert.equal(plan.days[plan.days.length - 1].date, TERM_CONFIG.period.end);
});

test('marks exam days and never schedules study after exam', () => {
  const plan = buildPlan(COURSES, empty(), beforeStart);
  for (const c of COURSES) {
    const examDate = c.exam.dateIso.slice(0, 10);
    const examDay = plan.days.find((d) => d.date === examDate);
    if (examDay) assert.equal(examDay.isExamDay, true);
    for (const day of plan.days) {
      if (day.date > examDate) {
        assert.ok(
          !day.blocks.some((b) => b.kind === 'study' && b.courseId === c.id),
          `Scheduled ${c.id} after its exam on ${day.date}`
        );
      }
    }
  }
});

test('rest day removes study blocks', () => {
  const s = empty();
  s.dayModes[TERM_CONFIG.period.start] = 'rest';
  const plan = buildPlan(COURSES, s, beforeStart);
  assert.equal(plan.days[0].blocks.filter((b) => b.kind === 'study').length, 0);
});

test('semester preset uses evening weekday slots and weekend daytime slots', () => {
  const base = COURSES[0];
  const threeCourses: CourseMeta[] = ['c1', 'c2', 'c3'].map((id, idx) => ({
    ...base,
    id,
    code: id.toUpperCase(),
    exam: { ...base.exam, dateIso: `2027-01-1${idx + 1}T09:00:00+01:00` },
    chapters: [{ ...base.chapters[0], courseId: id }],
  }));
  const plan = buildPlan(threeCourses, empty(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-10', label: 'Semester' }, // Mon Jan 4 -> Sun Jan 10
    schedulePreset: 'semester',
  });
  const monday = plan.days.find((d) => d.date === '2027-01-04')!;
  const saturday = plan.days.find((d) => d.date === '2027-01-09')!;
  const monStudy = monday.blocks.filter((b) => b.kind === 'study');
  const satStudy = saturday.blocks.filter((b) => b.kind === 'study');
  assert.equal(monStudy.length, 2);
  assert.equal(monStudy[0].start, '18:00');
  assert.equal(satStudy.length, 3);
  assert.equal(satStudy[0].start, '10:00');
});

test('renders two exams on the same day without overwriting either', () => {
  const base = COURSES[0];
  const a: CourseMeta = {
    ...base,
    id: 'exam-a',
    code: 'EXAMA',
    exam: { ...base.exam, dateIso: '2027-01-10T09:00:00+01:00', timeLabel: '09:00 – 11:00' },
    chapters: [{ ...base.chapters[0], courseId: 'exam-a' }],
  };
  const b: CourseMeta = {
    ...base,
    id: 'exam-b',
    code: 'EXAMB',
    exam: { ...base.exam, dateIso: '2027-01-10T14:00:00+01:00', timeLabel: '14:00 – 16:00' },
    chapters: [{ ...base.chapters[0], courseId: 'exam-b' }],
  };
  const plan = buildPlan([a, b], empty(), beforeStart, {
    period: { start: '2027-01-01', end: '2027-01-12', label: 'Test' },
    schedulePreset: 'blocus',
  });
  const day = plan.days.find((d) => d.date === '2027-01-10')!;
  const examBlocks = day.blocks.filter((x) => x.kind === 'exam');
  assert.equal(examBlocks.length, 2);
  assert.equal(examBlocks[0].courseId, 'exam-a');
  assert.equal(examBlocks[1].courseId, 'exam-b');
});

test('handles TBA exam dates without failing or marking an exam day', () => {
  const base = COURSES[0];
  const tbaCourse: CourseMeta = {
    ...base,
    id: 'tba-course',
    code: 'TBA101',
    exam: { ...base.exam, dateIso: 'TBA', dateLabel: 'TBA', timeLabel: 'TBA' },
    chapters: [{ ...base.chapters[0], courseId: 'tba-course' }],
  };
  const plan = buildPlan([tbaCourse], empty(), beforeStart, {
    period: { start: '2027-01-01', end: '2027-01-07', label: 'Test' },
    schedulePreset: 'blocus',
  });
  assert.equal(plan.days.some((d) => d.isExamDay), false);
  assert.ok(plan.days.some((d) => d.blocks.some((b) => b.kind === 'study' && b.courseId === 'tba-course')));
});

test('personalSchedule clusters close campus classes with one round-trip commute and avoids overlaps', () => {
  const plan = buildPlan(COURSES, empty(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-05', label: 'Personal' }, // Mon Jan 4
    personalSchedule: {
      commuteMin: 30,
      dayStart: '08:00',
      dayEnd: '21:30',
      blockMin: 90,
      breakMin: 15,
      busyEvents: [
        { day: 1, start: '09:00', end: '11:00', title: 'Lecture A', location: 'campus' },
        { day: 1, start: '11:30', end: '13:00', title: 'Lecture B', location: 'campus' },
      ],
    },
  });
  const mon = plan.days[0];
  const commutes = mon.blocks.filter((b) => b.kind === 'commute');
  assert.equal(commutes.length, 2, 'Should emit exactly one outbound and one return commute for clustered lectures');
  assert.equal(commutes[0].start, '08:30');
  assert.equal(commutes[0].end, '09:00');
  assert.equal(commutes[1].start, '13:00');
  assert.equal(commutes[1].end, '13:30');
  // Verify no study block overlaps any class or commute
  const busy = mon.blocks.filter((b) => b.kind === 'class' || b.kind === 'commute');
  const studies = mon.blocks.filter((b) => b.kind === 'study');
  assert.ok(studies.length >= 1);
  for (const s of studies) {
    for (const f of busy) {
      assert.ok(!(s.start < f.end && f.start < s.end), `Study ${s.start}-${s.end} overlaps ${f.title} ${f.start}-${f.end}`);
    }
  }
});

console.log(`${n} planner tests passed`);
