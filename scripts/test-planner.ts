import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { TERM_CONFIG } from '../src/term.config';
import type { CourseMeta } from '../src/types/course';
import { chapterMastery, levelLabel, nextQuizResult } from '../src/utils/mastery';
import { planSession } from '../src/session/steps';
import { addActivity } from '../src/utils/activity';
import { buildPlan, FREE_SLOT, PlannerState, shownPlan, StudyPlan } from '../src/utils/planner';
import { addDays, enumerateDates } from '../src/utils/scheduleEngine';
import { checkinLessons, studyTarget } from '../src/utils/studyDay';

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

test('a course without an exam date is planned without announcing a countdown', () => {
  const undated = COURSES.map((c) => ({ ...c, exam: { ...c.exam, dateIso: 'TBA' } }));
  const plan = buildPlan(undated, empty(), beforeStart);
  const reasons = plan.days.flatMap((d) => d.blocks.flatMap((b) => (b.adaptiveReason ? [b.adaptiveReason] : [])));
  assert.ok(reasons.length > 0);
  assert.deepEqual(reasons.filter((r) => /exam/i.test(r) || /·\s*$/.test(r)), []);
  assert.deepEqual([...new Set(plan.courses.map((c) => c.dated))], [false]);
});

test('check-in keeps free study on the correct day without creating a planned session', () => {
  const plan = buildPlan(COURSES, empty(), beforeStart);
  const day = { ...plan.days[0], blocks: [] };
  const { key, chapter, courseId } = plan.chapters[0];
  const evidence = { activity: { [key]: { [day.date]: 2 }, 'removed:chapter': { [day.date]: 3 } }, chapterNotes: {} };
  const rows = checkinLessons(day, plan.chapters, evidence);
  assert.deepEqual(rows.map(l => [l.title, l.done, l.planned]), [[chapter.title, true, false]]);
  assert.deepEqual(checkinLessons(plan.days[1], plan.chapters, evidence).filter(l => !l.planned), []);
  const note = { at: +new Date(`${day.date}T12:00:00`), text: 'My own example' };
  assert.equal(checkinLessons(day, plan.chapters, { activity: {}, chapterNotes: { [key]: note } })[0].key, key);
  const feedback = { date: day.date, lessons: {}, dayFeeling: 70, note: '', savedAt: note.at, excluded: [key] };
  assert.equal(checkinLessons({ ...day, feedback }, plan.chapters, evidence)[0].done, false);
  const block = { id: 'a', title: chapter.title, courseId, chapterId: chapter.id, kind: 'study' as const, start: '11:00', end: '12:00', durationMin: 60 };
  const repeated = checkinLessons({ ...day, blocks: [block, { ...block, id: 'b', done: true }] }, plan.chapters, evidence);
  assert.deepEqual(repeated.map(l => [l.key, l.done, l.planned]), [[key, true, true]]);
});

test('a planned block leads to its study session, or to the syllabus for queued chapters', () => {
  const course = COURSES[0];
  const chapterId = course.chapters[0].id;
  const block = { id: 'a', title: 'Practice', kind: 'study' as const, chapterId, start: '11:00', end: '12:00', durationMin: 60, purpose: 'reinforce' as const };
  assert.equal(studyTarget(block, course, '2027-01-05').href, `#/course/${course.id}/${chapterId}/session/reinforce?d=2027-01-05`);
  assert.equal(studyTarget(block, course).chapterHref, `#/course/${course.id}/${chapterId}/study`);
  const notes = { ...course, chapters: [{ ...course.chapters[0], sections: [], exercises: [], flashcards: [], quiz: [] }] };
  assert.equal(studyTarget(block, notes).href, `#/course/${course.id}/${chapterId}/study`);
  assert.equal(studyTarget({ ...block, chapterId: 'not-authored' }, course).href, `#/course/${course.id}`);
});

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

test('a session the student removed stays out, and can be put back', () => {
  const day = TERM_CONFIG.period.start;
  const studied = (s: PlannerState) => buildPlan(COURSES, s, beforeStart).days[0].blocks.filter((b) => b.kind === 'study');
  const before = studied(empty());
  const gone = before[0];
  const s = empty();
  s.pins[day] = { [gone.slot!]: FREE_SLOT };
  const after = studied(s);
  assert.deepEqual(after.map((b) => b.slot), before.slice(1).map((b) => b.slot));
  assert.deepEqual(buildPlan(COURSES, s, beforeStart).days[0].freed, [{ slot: gone.slot, start: gone.start, end: gone.end }]);
  assert.equal(buildPlan(COURSES, empty(), beforeStart).days[0].freed, undefined);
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
    chapters: ['ch-1', 'ch-2', 'ch-3'].map((cid) => ({ ...base.chapters[0], courseId: id, id: cid })),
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

test('custom chapterWeights in config drive weighted course mean and scheduling priority', () => {
  const base = COURSES[0];
  const chA = { ...base.chapters[0], courseId: 'w-course', id: 'ch-a', weight: undefined };
  const chB = { ...base.chapters[0], courseId: 'w-course', id: 'ch-b', weight: undefined };
  const course: CourseMeta = {
    ...base,
    id: 'w-course',
    code: 'W101',
    exam: { ...base.exam, dateIso: '2027-01-20T09:00:00+01:00' },
    chapters: [chA, chB],
  };

  const stateA = empty();
  const nowMs = +new Date('2027-01-03T20:00:00');
  for (const sec of chA.sections) stateA.readSections[`w-course:ch-a:${sec.id}`] = true;
  for (const q of chA.quiz) stateA.quizResults[`w-course:ch-a:${q.id}`] = { correct: true, attempts: 1, lastAnswered: nowMs };
  for (const ex of chA.exercises) stateA.exerciseGrades[`w-course:ch-a:${ex.id}`] = { grade: 'alone', at: nowMs };
  for (const c of chA.flashcards) {
    stateA.sm2Cards[`w-course:ch-a:${c.id}`] = { reps: 3, lapses: 0, interval: 10, ease: 2.5, lastReviewed: nowMs, due: nowMs + 86400_000 };
  }

  const heavyA = buildPlan([course], stateA, nowMs, {
    period: { start: '2027-01-04', end: '2027-01-10', label: 'Weights' },
    schedulePreset: 'semester',
    chapterWeights: { 'w-course': { 'ch-a': 3, 'ch-b': 1 } },
  });
  const heavyB = buildPlan([course], stateA, nowMs, {
    period: { start: '2027-01-04', end: '2027-01-10', label: 'Weights' },
    schedulePreset: 'semester',
    chapterWeights: { 'w-course': { 'ch-a': 1, 'ch-b': 3 } },
  });
  assert.ok(heavyA.courses[0].level > heavyB.courses[0].level, `Expected heavyA (${heavyA.courses[0].level}) > heavyB (${heavyB.courses[0].level})`);

  // Verify scheduling priority between two started chapters with identical level (>= 10 so neither is treated as new)
  const stateSame = empty();
  for (const sec of chA.sections) stateSame.readSections[`w-course:ch-a:${sec.id}`] = true;
  for (const sec of chB.sections) stateSame.readSections[`w-course:ch-b:${sec.id}`] = true;
  stateSame.activity['w-course:ch-a'] = { '2027-01-02': 4 };
  stateSame.activity['w-course:ch-b'] = { '2027-01-02': 4 };
  const prioB = buildPlan([course], stateSame, nowMs, {
    period: { start: '2027-01-04', end: '2027-01-10', label: 'Priority' },
    schedulePreset: 'semester',
    chapterWeights: { 'w-course': { 'ch-a': 1, 'ch-b': 5 } },
  });
  const firstStudy = prioB.days[0].blocks.find((b) => b.kind === 'study');
  assert.equal(firstStudy?.chapterId, 'ch-b', 'Higher-weighted chapter should be scheduled first');
});

test('progressive semester spaces out a mastered chapter instead of scheduling it every day', () => {
  const base = COURSES[0];
  const course: CourseMeta = {
    ...base,
    id: 'single',
    code: 'S101',
    exam: { ...base.exam, dateIso: '2027-01-26T09:00:00+01:00' },
    chapters: [{ ...base.chapters[0], courseId: 'single', id: 'ch-1' }],
  };
  const plan = buildPlan([course], empty(), +new Date('2026-12-31T20:00:00'), {
    period: { start: '2027-01-01', end: '2027-01-25', label: '25-day semester' },
    schedulePreset: 'semester',
  });
  const sessionCount = plan.days.reduce((sum, d) => sum + d.blocks.filter((b) => b.kind === 'study' && b.chapterId === 'ch-1').length, 0);
  assert.ok(sessionCount > 0 && sessionCount < 15, `Expected 0 < sessions < 15 across 25 days, got ${sessionCount}`);
});

test('late personalSchedule event pushes end-of-day check-in after the event without overlap', () => {
  const plan = buildPlan(COURSES, empty(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-04', label: 'Late event' }, // Mon Jan 4
    personalSchedule: {
      commuteMin: 0,
      dayStart: '08:00',
      dayEnd: '21:30',
      busyEvents: [{ day: 1, start: '20:30', end: '22:00', title: 'Late sport', location: 'other' }],
    },
  });
  const mon = plan.days[0];
  const checkin = mon.blocks.find((b) => b.kind === 'checkin');
  assert.ok(checkin, 'Expected check-in block');
  assert.ok(checkin.start >= '22:00', `Expected checkin.start >= 22:00, got ${checkin.start}`);
  const fixed = mon.blocks.filter((b) => b.kind === 'class' || b.kind === 'commute' || b.kind === 'meal');
  for (const f of fixed) {
    assert.ok(!(checkin.start < f.end && f.start < checkin.end), `Check-in ${checkin.start}-${checkin.end} overlaps ${f.title} ${f.start}-${f.end}`);
  }
});

test('multi-campus: ULB Solbosch vs UCL LLN on different days, transfer Solbosch->Erasme, 4h gap same campus = 0 commute + 10m buffer', () => {
  const plan = buildPlan(COURSES, empty(), +new Date('2027-01-03T20:00:00'), {
    period: { start: '2027-01-04', end: '2027-01-06', label: 'Multi-Campus' }, // Mon Jan 4, Tue Jan 5, Wed Jan 6
    personalSchedule: {
      commuteMin: 30,
      commuteByCampus: { 'ULB Solbosch': 25, 'ULB Erasme': 40, 'UCL LLN': 50 },
      campusTransfers: { 'ULB Solbosch->ULB Erasme': 35 },
      transitionMin: 10,
      dayStart: '08:00',
      dayEnd: '21:30',
      blockMin: 90,
      breakMin: 15,
      busyEvents: [
        // Mon: Solbosch morning -> Erasme afternoon (inter-campus transfer)
        { day: 1, start: '09:00', end: '11:00', title: 'Lecture Solbosch', location: 'campus', campus: 'ULB Solbosch' },
        { day: 1, start: '14:00', end: '16:00', title: 'Lab Erasme', location: 'campus', campus: 'ULB Erasme' },
        // Tue: UCL LLN (50m commute each way)
        { day: 2, start: '10:00', end: '12:00', title: 'Lecture UCL', location: 'campus', campus: 'UCL LLN' },
        // Wed: ULB Solbosch morning + 4h gap + ULB Solbosch afternoon -> NO commute in the 4h gap!
        { day: 3, start: '09:00', end: '11:00', title: 'Morning Solbosch', location: 'campus', campus: 'ULB Solbosch' },
        { day: 3, start: '15:00', end: '17:00', title: 'Afternoon Solbosch', location: 'campus', campus: 'ULB Solbosch' },
      ],
    },
  });

  const mon = plan.days[0];
  const monCommutes = mon.blocks.filter((b) => b.kind === 'commute');
  assert.equal(monCommutes.length, 3, 'Mon: outbound Solbosch + transfer Solbosch->Erasme + return Erasme');
  assert.equal(monCommutes[0].durationMin, 25);
  assert.equal(monCommutes[1].durationMin, 35);
  assert.equal(monCommutes[1].title, 'Transfer: ULB Solbosch → ULB Erasme');
  assert.equal(monCommutes[2].durationMin, 40);

  const tue = plan.days[1];
  const tueCommutes = tue.blocks.filter((b) => b.kind === 'commute');
  assert.equal(tueCommutes.length, 2);
  assert.equal(tueCommutes[0].durationMin, 50);
  assert.equal(tueCommutes[1].durationMin, 50);

  const wed = plan.days[2];
  const wedCommutes = wed.blocks.filter((b) => b.kind === 'commute');
  assert.equal(wedCommutes.length, 2, 'Wed: 4h gap on same campus must NOT trigger a commute');
  assert.equal(wedCommutes[0].start, '08:35');
  assert.equal(wedCommutes[1].start, '17:00');
  // Verify >= 10 min breathing room between fixed blocks and carved study blocks
  const fixed = wed.blocks.filter((b) => b.kind === 'class' || b.kind === 'commute');
  const studies = wed.blocks.filter((b) => b.kind === 'study');
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  for (const s of studies) {
    for (const f of fixed) {
      const gap = Math.max(toMin(f.start) - toMin(s.end), toMin(s.start) - toMin(f.end));
      assert.ok(gap >= 10, `Expected >= 10m buffer between study ${s.start}-${s.end} and ${f.title} ${f.start}-${f.end}, got ${gap}m`);
    }
  }
});

const studyCourse = COURSES[0];
const studyChapter = studyCourse.chapters[0];
const chapterKey = `${studyCourse.id}:${studyChapter.id}`;
const noon = (date: string) => +new Date(`${date}T12:00:00`);

const shiftedDay = '2027-01-04';
const shiftedConfig = {
  period: { start: shiftedDay, end: '2027-01-06', label: 'Calendar change' },
  schedulePreset: 'blocus' as const,
};
const importedConfig = {
  ...shiftedConfig,
  personalSchedule: {
    dayStart: '08:30', dayEnd: '21:40', commuteMin: 0, blockMin: 90, breakMin: 15,
    busyEvents: [],
    meals: [
      { start: '12:10', end: '13:30', title: 'Lunch' },
      { start: '18:50', end: '20:00', title: 'Dinner' },
    ],
  },
};
const studyBlocks = (plan: StudyPlan) => plan.days[0].blocks.filter((b) => b.kind === 'study');
const shiftedCourse = {
  ...studyCourse,
  exam: { ...studyCourse.exam, dateIso: 'TBA' },
  chapters: [1, 2, 3, 4].map((num) => ({ ...studyChapter, id: `shifted-${num}`, num })),
};

test('an imported timetable moves frozen sessions without losing or marking them missed', () => {
  const now = +new Date(`${shiftedDay}T13:00:00`);
  const s = empty();
  const first = buildPlan([shiftedCourse], s, now, shiftedConfig);
  const old = first.toFreeze!.plan;
  s.dayPlans[shiftedDay] = old;
  const kept = JSON.stringify(old);
  assert.deepEqual(studyBlocks(buildPlan([shiftedCourse], s, now, shiftedConfig)), studyBlocks(first));
  const moved = buildPlan([shiftedCourse], s, now, importedConfig);
  const after = studyBlocks(moved);
  assert.deepEqual(after.map((b) => b.start), ['13:40', '15:25', '17:10', '20:10']);
  assert.deepEqual(after.map((b) => [b.courseId, b.chapterId]), studyBlocks(first).map((b) => [b.courseId, b.chapterId]));
  assert.deepEqual(after.map((b) => b.missed), [false, false, false, false]);
  assert.equal(moved.toFreeze, undefined);
  assert.equal(JSON.stringify(old), kept);
});

test('shown-slot removal after a timetable change removes only the chosen chapter', () => {
  const now = +new Date(`${shiftedDay}T13:00:00`);
  const s = empty();
  const old = buildPlan([shiftedCourse], s, now, shiftedConfig).toFreeze!.plan;
  s.dayPlans[shiftedDay] = old;
  const moved = buildPlan([shiftedCourse], s, now, importedConfig);
  const targets = studyBlocks(moved);
  const remove = targets[2];
  const shown = shownPlan(old, moved.days[0]);
  assert.notEqual(remove.slot, old.slots[2].slot);
  s.dayPlans[shiftedDay] = { frozen: false, slots: shown.filter((p) => p.slot !== remove.slot) };
  s.pins[shiftedDay] = { [remove.slot!]: FREE_SLOT };
  const expected = [targets[0], targets[1], targets[3]];
  const rebuilt = studyBlocks(buildPlan([shiftedCourse], s, now, importedConfig));
  assert.deepEqual(rebuilt.filter((b) => expected.some((x) => x.chapterId === b.chapterId && x.courseId === b.courseId))
    .map((b) => [b.courseId, b.chapterId, b.start]), expected.map((b) => [b.courseId, b.chapterId, b.start]));
  assert.ok(!rebuilt.some((b) => b.courseId === remove.courseId && b.chapterId === remove.chapterId));
  assert.equal(rebuilt.find((b) => b.slot === remove.slot), undefined);
});

test('a displaced session cannot take a slot the student just pinned or swapped', () => {
  const now = +new Date(`${shiftedDay}T13:00:00`);
  const s = empty();
  const old = buildPlan([shiftedCourse], s, now, shiftedConfig).toFreeze!.plan;
  s.dayPlans[shiftedDay] = old;
  const shorter = {
    ...importedConfig, personalSchedule: { ...importedConfig.personalSchedule, dayStart: '15:25' },
  };
  const course = { ...shiftedCourse, chapters: [...shiftedCourse.chapters, { ...studyChapter, id: 'replacement', num: 5 }] };
  const moved = buildPlan([course], s, now, shorter);
  const blocks = studyBlocks(moved);
  assert.deepEqual(blocks.map((b) => [b.start, b.chapterId]), [
    ['15:25', 'shifted-1'], ['17:10', 'shifted-2'], ['20:10', 'shifted-3'],
  ]);
  const shown = shownPlan(old, moved.days[0]);
  const first = blocks[0].slot!, last = blocks[2].slot!;
  const key = (chapter: string) => `${course.id}:${chapter}`;
  for (const [remove, pins, expected] of [
    [[last], { [last]: key('replacement') }, ['shifted-1', 'shifted-2', 'replacement']],
    [[last], { [last]: key('shifted-3') }, ['shifted-1', 'shifted-2', 'shifted-3']],
    [[first, last], { [first]: key('shifted-3'), [last]: key('shifted-1') }, ['shifted-3', 'shifted-2', 'shifted-1']],
  ] as const) {
    s.dayPlans[shiftedDay] = { frozen: false, slots: shown.filter((p) => !(remove as readonly number[]).includes(p.slot)) };
    s.pins[shiftedDay] = pins;
    const edited = buildPlan([course], s, now, shorter);
    assert.deepEqual(studyBlocks(edited).map((b) => b.chapterId), expected);
    s.dayPlans[shiftedDay] = edited.toFreeze!.plan;
    assert.deepEqual(studyBlocks(buildPlan([course], s, now, shorter)).map((b) => b.chapterId), expected);
  }
});

test('completed work does not displace unfinished work from the only four surviving study slots', () => {
  const s = empty();
  const course = { ...shiftedCourse, chapters: [{ ...studyChapter, id: 'morning', num: 1 }, ...shiftedCourse.chapters] };
  const original = buildPlan([course], s, +new Date(`${shiftedDay}T10:00:00`), shiftedConfig);
  const old = original.toFreeze!.plan;
  s.dayPlans[shiftedDay] = { ...old, slots: old.slots.map((slot, i) => i === 0 ? { ...slot, done: true } : slot) };
  const now = +new Date(`${shiftedDay}T13:00:00`);
  const unchanged = studyBlocks(buildPlan([course], s, now, shiftedConfig));
  assert.deepEqual(unchanged.map((b) => [b.chapterId, b.start]), studyBlocks(original).map((b) => [b.chapterId, b.start]));
  assert.equal(unchanged[0].done, true);
  const shorter = {
    ...importedConfig, personalSchedule: { ...importedConfig.personalSchedule, dayStart: '13:40' },
  };
  const moved = buildPlan([course], s, now, shorter);
  assert.deepEqual(studyBlocks(moved).map((b) => [b.chapterId, b.start, b.missed]), [
    ['shifted-1', '13:40', false], ['shifted-2', '15:25', false], ['shifted-3', '17:10', false], ['shifted-4', '20:10', false],
  ]);
  assert.equal(moved.toFreeze, undefined);
});

test('evening work moves into the last available live slots when the study day is shortened', () => {
  const s = empty();
  s.dayPlans[shiftedDay] = { frozen: true, slots: [
    { slot: 3, key: `${shiftedCourse.id}:shifted-1`, purpose: 'learn', start: '18:00', end: '19:15' },
    { slot: 4, key: `${shiftedCourse.id}:shifted-2`, purpose: 'learn', start: '20:00', end: '21:40' },
  ] };
  const shorter = {
    ...importedConfig, personalSchedule: { ...importedConfig.personalSchedule, dayEnd: '17:30' },
  };
  const earlier = buildPlan([shiftedCourse], s, noon(shiftedDay), shorter);
  assert.deepEqual(studyBlocks(earlier).map((b) => [b.chapterId, b.start, b.missed]), [
    ['shifted-1', '13:40', false], ['shifted-2', '15:25', false],
  ]);
  assert.equal(earlier.toFreeze, undefined);
});

test('a session is not missed until both ends have passed, and old plans keep their indexes', () => {
  const s = empty();
  const position = { slot: 1, key: chapterKey, purpose: 'learn' as const };
  const course: CourseMeta = { ...studyCourse, exam: { ...studyCourse.exam, dateIso: 'TBA' } };
  const block = (time: string) =>
    studyBlocks(buildPlan([course], s, +new Date(`${shiftedDay}T${time}:00`), importedConfig))[0];
  s.dayPlans[shiftedDay] = { frozen: true, slots: [{ ...position, start: '10:30', end: '12:30' }] };
  assert.deepEqual([block('12:10').end, block('12:10').missed, block('12:31').missed], ['12:00', false, true]);
  s.dayPlans[shiftedDay] = { frozen: true, slots: [position] };
  assert.deepEqual([block('12:10').start, block('12:10').missed], ['10:15', true]);
});

test('a finished session remains visible when its old evening slot disappears', () => {
  const s = empty();
  s.dayPlans[shiftedDay] = { frozen: true, slots: [{ slot: 4, key: chapterKey, purpose: 'review', start: '20:15', end: '21:40', done: true }] };
  const shorter = {
    ...importedConfig, personalSchedule: { ...importedConfig.personalSchedule, dayEnd: '18:40' },
  };
  const course: CourseMeta = { ...studyCourse, exam: { ...studyCourse.exam, dateIso: 'TBA' } };
  const blocks = studyBlocks(buildPlan([course], s, noon(shiftedDay), shorter));
  assert.deepEqual(blocks.map((b) => [b.chapterId, b.start, b.done, b.missed]), [[studyChapter.id, '17:10', true, false]]);
});

test('warm-up activity keeps its study credit without completing a regular slot', () => {
  const today = '2027-01-04';
  const now = noon(today);
  const position = { slot: 0, key: chapterKey, purpose: 'learn' as const };
  const s = empty();
  const course: CourseMeta = { ...studyCourse, exam: { ...studyCourse.exam, dateIso: '2027-01-05' } };
  const config = { period: { start: today, end: '2027-01-05', label: 'Exams' } };
  const done = (manual?: boolean) => {
    s.dayPlans[today] = { frozen: true, slots: [{ ...position, ...(manual === undefined ? {} : { done: manual }) }] };
    return buildPlan([course], s, now, config).days[0].blocks.find(b => b.kind === 'study' && b.slot === position.slot)?.done;
  };

  for (let i = 0; i < 6; i++) s.activity = addActivity(s.activity, chapterKey, today, 1, true);
  assert.equal(done(), false, 'a warm-up today must not complete the regular slot today');
  assert.equal(done(true), true, 'a manual completion remains');
  assert.equal(chapterMastery(studyChapter, s, now).lastStudied, today);
  const plan = buildPlan([course], s, now, config);
  assert.ok(checkinLessons({ ...plan.days[0], blocks: [] }, plan.chapters, { activity: s.activity, chapterNotes: {} }).some(l => l.key === chapterKey && l.done));

  s.activity = addActivity(s.activity, chapterKey, today, 3);
  assert.equal(done(), false, 'warm-up and regular points must not combine for completion');
  s.activity = addActivity(s.activity, chapterKey, today, 3);
  assert.equal(done(), true, 'later regular work can still complete the slot');
  assert.equal(done(false), false, 'a manual unchecked slot stays unchecked');
});
test('a day kept in one language is read in the current one, and stays as stored', () => {
  const now = noon(TERM_CONFIG.period.start);
  const english = buildPlan(COURSES, empty(), now, TERM_CONFIG, 'en');
  const s = empty();
  s.dayPlans[english.toFreeze!.date] = english.toFreeze!.plan;
  const stored = JSON.stringify(s.dayPlans);
  const reasons = (lang: 'en' | 'fr', state: PlannerState) =>
    buildPlan(COURSES, state, now, TERM_CONFIG, lang).days[0].blocks.flatMap((b) => (b.adaptiveReason ? [b.adaptiveReason] : []));
  assert.ok(reasons('en', s).length > 0);
  assert.deepEqual(reasons('fr', s), reasons('fr', empty()));
  assert.notDeepEqual(reasons('fr', s), reasons('en', s));
  assert.equal(JSON.stringify(s.dayPlans), stored);
});

const readAll = (s: PlannerState) => {
  for (const sec of studyChapter.sections) s.readSections[`${chapterKey}:${sec.id}`] = true;
  return s;
};
const checkin = (date: string, dayFeeling: number, score?: number) => ({
  date, dayFeeling, note: '', savedAt: noon(date),
  lessons: score === undefined ? {} : { [chapterKey]: { key: chapterKey, courseId: studyCourse.id, chapterId: studyChapter.id, chapterTitle: studyChapter.title, score } },
});

test('a completed or rated frozen slot stops showing its outdated reason in either language', () => {
  const s = empty();
  const course: CourseMeta = { ...studyCourse, chapters: [studyChapter], exam: { ...studyCourse.exam, dateIso: 'TBA' } };
  const now = noon(shiftedDay);
  const original = buildPlan([course], s, now, shiftedConfig, 'fr');
  const first = studyBlocks(original)[0];
  assert.match(first.adaptiveReason ?? '', /pas encore commencé/i);
  const { date, plan } = original.toFreeze!;
  const slot = plan.slots[0];
  for (const done of [true, false]) {
    s.dayPlans[date] = { ...plan, slots: [{ ...slot, done }] };
    if (!done) s.dayFeedbacks[date] = checkin(date, 80, 75);
    const kept = JSON.stringify(s.dayPlans);
    for (const lang of ['fr', 'en'] as const) {
      const shown = studyBlocks(buildPlan([course], s, now, shiftedConfig, lang))[0];
      assert.deepEqual([shown.slot, shown.start, shown.end, shown.done], [first.slot, first.start, first.end, done]);
      assert.equal(shown.adaptiveReason, undefined);
    }
    assert.equal(JSON.stringify(s.dayPlans), kept);
  }
});

test('reading, completed sessions and self-rating never raise the demonstrated level', () => {
  const s = readAll(empty());
  s.activity[chapterKey] = { '2027-01-02': 20 };
  s.dayPlans['2027-01-02'] = { frozen: true, slots: [{ slot: 0, key: chapterKey, purpose: 'learn', done: true }] };
  s.dayFeedbacks['2027-01-02'] = checkin('2027-01-02', 80, 100);
  const m = chapterMastery(studyChapter, s, noon('2027-01-03'));
  assert.deepEqual([m.level, m.started, m.checked, m.toCheck, m.rating], [0, true, false, true, 100]);
  assert.equal(levelLabel(m).label, 'Not checked');
});

test('passive work does not restore forgotten knowledge, and a failed exercise or lapsed card proves nothing', () => {
  const s = empty();
  s.exerciseGrades[`${chapterKey}:${studyChapter.exercises[0].id}`] = { grade: 'alone', at: noon('2027-01-01') };
  const before = chapterMastery(studyChapter, s, noon('2027-01-20')).level;
  readAll(s).activity[chapterKey] = { '2027-01-20': 20 };
  assert.ok(before > 0);
  assert.equal(chapterMastery(studyChapter, s, noon('2027-01-20')).level, before);
  const failed = empty();
  failed.exerciseGrades[`${chapterKey}:${studyChapter.exercises[0].id}`] = { grade: 'failed', at: noon('2027-01-01') };
  failed.sm2Cards[`${chapterKey}:${studyChapter.flashcards[0].id}`] = { reps: 0, lapses: 1, interval: 0, ease: 2.3, lastReviewed: noon('2027-01-01'), due: 0 };
  assert.equal(chapterMastery(studyChapter, failed, noon('2027-01-01')).level, 0);
});

test('solutions marked before grades existed still count', () => {
  const s = empty();
  s.exercisesDone[`${chapterKey}:${studyChapter.exercises[0].id}`] = true;
  assert.ok(chapterMastery(studyChapter, s, noon('2027-01-03')).level > 0);
});

test('read but unchecked chapters are planned as practice, with the reason', () => {
  const plan = buildPlan([studyCourse], readAll(empty()), beforeStart);
  const block = plan.days.flatMap((d) => d.blocks).find((b) => b.kind === 'study' && b.chapterId === studyChapter.id)!;
  assert.equal(block.purpose, 'practice');
  assert.match(block.adaptiveReason!, /not checked yet/i);
});

test('a first miss after successes is not a recurring mistake, nor is an early correction', () => {
  const s = empty();
  const key = `${chapterKey}:${studyChapter.quiz[0].id}`;
  for (const correct of [true, true, false, true]) {
    s.quizResults[key] = nextQuizResult(s.quizResults[key], correct, beforeStart);
  }
  assert.equal(chapterMastery(studyChapter, s, beforeStart).recurring, 0);
  s.quizResults[key] = nextQuizResult(s.quizResults[key], false, beforeStart);
  assert.equal(chapterMastery(studyChapter, s, beforeStart).recurring, 1);
  s.quizResults[key] = nextQuizResult(s.quizResults[key], true, beforeStart + 12 * 3600_000);
  assert.equal(chapterMastery(studyChapter, s, beforeStart + 12 * 3600_000).recurring, 0);
});

test('regrading one exam response replaces its grade without creating recurring errors', () => {
  const s = empty();
  const key = `${chapterKey}:${studyChapter.quiz[0].id}`;
  const attempt = { at: beforeStart, before: undefined };
  for (const correct of [false, true, false]) {
    s.quizResults[key] = nextQuizResult(s.quizResults[key], correct, attempt);
    assert.equal(s.quizResults[key].correct, correct);
    assert.equal(s.quizResults[key].attempts, 1);
    assert.equal(s.quizResults[key].misses ?? 0, correct ? 0 : 1);
    assert.equal(chapterMastery(studyChapter, s, beforeStart).recurring, 0);
  }
  const second = { at: beforeStart + 1, before: s.quizResults[key] };
  const again = nextQuizResult(second.before, false, second);
  assert.equal(again.misses, 2);
  assert.equal(nextQuizResult(again, true, second).misses, 1);
  assert.equal(nextQuizResult(again, true, attempt), again);
});

test('points that keep coming back mark the chapter difficult', () => {
  const s = empty();
  for (const c of studyChapter.flashcards.slice(0, 2))
    s.sm2Cards[`${chapterKey}:${c.id}`] = { reps: 0, lapses: 3, interval: 0, ease: 1.9, lastReviewed: beforeStart, due: beforeStart };
  const m = chapterMastery(studyChapter, s, beforeStart);
  assert.deepEqual([m.recurring, m.difficult], [2, true]);
});

test('a low check-in triggers recovery for two days, then expires', () => {
  const s = empty();
  const start = TERM_CONFIG.period.start;
  s.dayFeedbacks[start] = checkin(start, 20);
  const plan = buildPlan(COURSES, s, noon(start));
  assert.deepEqual(plan.days.slice(1, 4).map((d) => d.recoveryMode), [true, true, false]);
});

test('an undated course with a partly read chapter still gives a reason', () => {
  const s = empty();
  s.readSections[`${chapterKey}:${studyChapter.sections[0].id}`] = true;
  const undated = { ...studyCourse, exam: { ...studyCourse.exam, dateIso: 'TBA' } };
  for (const [lang, text] of [['en', /^Reading started/], ['fr', /^Lecture commencée/]] as const) {
    const plan = buildPlan([undated], s, beforeStart, undefined, lang);
    const block = plan.days.flatMap((d) => d.blocks).find((b) => b.kind === 'study' && b.chapterId === studyChapter.id)!;
    assert.match(block.adaptiveReason!, text);
  }
});

test('a failed card does not restore older successes, with or without a self-rating', () => {
  const s = empty();
  for (const q of studyChapter.quiz.slice(0, 3))
    s.quizResults[`${chapterKey}:${q.id}`] = { correct: true, attempts: 1, lastAnswered: noon('2027-01-01') };
  for (const score of [undefined, 0, 100]) {
    const before = structuredClone(s);
    if (score !== undefined) before.dayFeedbacks['2027-01-20'] = checkin('2027-01-20', 80, score);
    const after = structuredClone(before);
    after.sm2Cards[`${chapterKey}:${studyChapter.flashcards[0].id}`] = { reps: 0, lapses: 1, interval: 0, ease: 2.3, lastReviewed: noon('2027-02-20'), due: 0 };
    after.activity[chapterKey] = { '2027-02-20': 3 };
    assert.ok(chapterMastery(studyChapter, after, noon('2027-02-20')).level <= chapterMastery(studyChapter, before, noon('2027-02-20')).level);
  }
});

test('a generated exercise leaves the other course exercises outstanding, and a marked course exercise counts once', () => {
  const ex = studyChapter.exercises[0];
  const ten = { ...studyChapter, sections: [], quiz: [], flashcards: [], exercises: Array.from({ length: 10 }, (_, i) => ({ ...ex, id: `e${i}` })) };
  const at = noon('2027-01-01');
  const s = empty();
  for (let i = 0; i < 4; i++) s.exerciseGrades[`${chapterKey}:e${i}`] = { grade: 'alone', at };
  const level = () => chapterMastery(ten, s, at).level;
  assert.equal(level(), 40);
  s.attempts = { [`${chapterKey}:e0`]: { score: 1, help: false, mistake: '', at } };
  assert.equal(level(), 40);
  s.attempts[`${chapterKey}:generated`] = { score: 1, help: false, mistake: '', at };
  assert.equal(level(), 45);
  const one = { ...ten, exercises: ten.exercises.slice(0, 1) };
  s.attempts = {};
  assert.equal(chapterMastery(one, s, at).level, 100);
  s.attempts[`${chapterKey}:e0`] = { score: 1, help: false, mistake: '', at };
  assert.equal(chapterMastery(one, s, at).level, 100);
});

const examAt = (id: string, date: string, time: string): CourseMeta => ({
  ...studyCourse,
  id,
  code: id.toUpperCase(),
  exam: { ...studyCourse.exam, dateIso: `${date}T${time.slice(0, 5)}:00+01:00`, timeLabel: time },
  chapters: [{ ...studyChapter, courseId: id }],
});
const twoExams = [examAt('ex-a', '2027-01-10', '09:00 – 11:00'), examAt('ex-b', '2027-01-11', '12:00 – 14:00')];
const campuses = {
  commuteMin: 30,
  commuteByCampus: { North: 25, South: 50 },
  dayStart: '08:00',
  dayEnd: '21:30',
  busyEvents: [],
};
const examPeriod = { period: { start: '2027-01-09', end: '2027-01-11', label: 'Exams' } };
const workedOn = (...ids: string[]) => {
  const s = empty();
  for (const id of ids) s.readSections[`${id}:${studyChapter.id}:${studyChapter.sections[0].id}`] = true;
  return s;
};

test('the exam day recalls only chapters worked on, and says when there is none', () => {
  const today = noon('2027-01-11');
  const day = (s: PlannerState) => buildPlan([twoExams[1]], s, today, examPeriod).days.find((d) => d.date === '2027-01-11')!;
  const unknown = day(empty());
  assert.equal(unknown.blocks.filter((b) => b.kind === 'study').length, 0);
  assert.match(unknown.adaptiveNote!, /nothing to recall/);
  assert.equal(day(workedOn('ex-b')).blocks.filter((b) => b.kind === 'study').length, 1);
  const cards = planSession(studyChapter, 'exam-warmup', empty(), today, true);
  assert.deepEqual(cards.map((x) => x.id), ['summary']);
});

test('before a noon exam the longest commute stays free of study', () => {
  const plan = buildPlan([twoExams[1]], workedOn('ex-b'), noon('2027-01-09'), { ...examPeriod, personalSchedule: campuses });
  const blocks = plan.days.find((d) => d.date === '2027-01-11')!.blocks;
  const travel = blocks.find((b) => b.kind === 'commute')!;
  assert.deepEqual([travel.start, travel.end], ['11:10', '12:00']);
  assert.ok(blocks.filter((b) => b.kind === 'study').every((b) => b.end <= '11:00'));
  const preset = buildPlan([twoExams[1]], workedOn('ex-b'), noon('2027-01-09'), examPeriod);
  assert.ok(preset.days.find((d) => d.date === '2027-01-11')!.blocks.filter((b) => b.kind === 'study').every((b) => b.end <= '11:30'));
});

test('between exams on the 10th and 11th the recall is optional, after recovery, and never against rest', () => {
  const s = workedOn('ex-b');
  const config = { ...examPeriod, personalSchedule: campuses };
  const tenth = (state: PlannerState, c: Parameters<typeof buildPlan>[3] = config) =>
    buildPlan(twoExams, state, noon('2027-01-09'), c).days.find((d) => d.date === '2027-01-10')!;
  const day = tenth(s);
  assert.equal(tenth(empty()).optional, undefined, 'a planned chapter is not a completed review');
  assert.equal(day.blocks.filter((b) => b.kind === 'study').length, 0);
  assert.equal(day.optional!.courseId, 'ex-b');
  assert.ok(day.optional!.start >= '13:50', day.optional!.start);
  assert.equal(day.optional!.durationMin, 30);
  assert.equal(tenth({ ...s, dayModes: { '2027-01-10': 'rest' } }).optional, undefined);
  assert.equal(tenth(s, { ...config, personalSchedule: { ...campuses, restWeekdays: [7] } }).optional, undefined);
  s.dayFeedbacks['2027-01-09'] = checkin('2027-01-09', 20);
  assert.equal(tenth(s).optional, undefined);
});

test('a longer slot than the chapter holds does not raise the projection', () => {
  const course = examAt('ex-c', '2027-01-05', '09:00 – 11:00');
  const plan = (minutes: number) =>
    buildPlan([course], empty(), noon('2027-01-03'), {
      period: { start: '2027-01-04', end: '2027-01-05', label: 'Scarce' },
      personalSchedule: { commuteMin: 0, dayStart: '09:00', dayEnd: '12:00', maxDailyStudyMin: minutes, blockMin: minutes, busyEvents: [] },
    });
  assert.equal(plan(120).chapters[0].projected, plan(60).chapters[0].projected);
  assert.deepEqual([plan(60).courses[0].plannedMin, plan(120).courses[0].plannedMin], [60, 120]);
  assert.ok(!plan(60).days[1].blocks.some((b) => b.purpose === 'exam-warmup'));
});

console.log(`${n} planner tests passed`);
