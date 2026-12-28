import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { TERM_CONFIG } from '../src/term.config';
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

console.log(`${n} planner tests passed`);
