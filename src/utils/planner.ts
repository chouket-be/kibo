import { TERM_CONFIG, TermConfig } from '../term.config';
import { Chapter, CourseId, CourseMeta } from '../types/course';
import { DailySchedule, DayMode, DayPlan, Pins, PlannedSession, ScheduleBlock, StudyPurpose } from '../types/schedule';
import { chapterMastery, chapterMinutes, chapterWeight, dateOf, daysBetween, Evidence, Mastery, retention, SESSION_POINTS, TARGET } from './mastery';
import {
  assemblePersonalBlocks,
  buildExamDayBlocks,
  buildExamDayMap,
  computePersonalDay,
  enumerateDates,
  formatShortDate,
  getIsoWeekday,
  getStudySlotsForDate,
  lessonKey,
  makeFixedBlocks,
  StudySlotTemplate,
} from './scheduleEngine';

export interface PlannerState extends Evidence {
  dayModes: Record<string, DayMode>;
  pins: Pins;
}

export interface ChapterOutlook {
  key: string;
  courseId: CourseId;
  chapter: Chapter;
  mastery: Mastery;
  /** Level expected on the day of the exam if the plan is followed. */
  projected: number;
  nextDate?: string;
}

export interface CourseOutlook {
  courseId: CourseId;
  level: number;
  projected: number;
  daysLeft: number;
  /** Work left to reach the target, and time given by the plan, in minutes. */
  needMin: number;
  plannedMin: number;
  status: 'done' | 'on-track' | 'tight' | 'late';
  /** Chapters that stay under 60% on the day of the exam. */
  atRisk: ChapterOutlook[];
}

export interface StudyPlan {
  days: DailySchedule[];
  /** Plan of today, to store when the day starts. */
  toFreeze?: { date: string; plan: DayPlan };
  courses: CourseOutlook[];
  chapters: ChapterOutlook[];
}

/** One chapter during the simulation of the coming days. */
interface Sim {
  key: string;
  courseId: CourseId;
  chapter: Chapter;
  real: Mastery;
  level: number;
  peak: number; // level just after the last session
  last?: string;
  studyDays: number;
  planned: number; // sessions planned from now on
  missed?: string;
  nextDate?: string;
}

const FORGETTING = 1.2; // extra time for the reviews
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const SUBTITLES: Record<StudyPurpose, string> = {
  learn: 'Read the sections, then do the flashcards',
  practice: 'Exercises first, then the questions of the quiz',
  reinforce: 'Redo your errors, then read the weak sections again',
  review: 'Flashcards and errors, without your notes',
  'oral-prep': 'Explain the chapter aloud, then check with the simulators',
  'exam-warmup': 'Short recap, nothing new',
};

const levelOn = (s: Sim, date: string) => (s.last ? s.peak * retention(daysBetween(s.last, date), s.studyDays) : s.level);

export function buildPlan(
  courses: CourseMeta[],
  state: PlannerState,
  nowMs: number,
  config: Pick<TermConfig, 'period' | 'schedulePreset' | 'personalSchedule' | 'chapterWeights'> = TERM_CONFIG
): StudyPlan {
  const period = config.period;
  const preset = config.schedulePreset ?? 'blocus';
  const personal = config.personalSchedule;
  const today = dateOf(nowMs);
  const now = new Date(nowMs);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dates = enumerateDates(period.start, period.end);
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const { examDates, courseExamDate } = buildExamDayMap(courses, period.end);
  const examDateOf = (id: CourseId) => courseExamDate[id] ?? period.end;
  const order = courses.map((c) => c.id).sort((a, b) => examDateOf(a).localeCompare(examDateOf(b)));

  const modeOf = (date: string, modes: Record<string, DayMode>): DayMode => {
    if (examDates[date]?.length) return 'normal';
    if (modes[date]) return modes[date];
    if (personal?.restWeekdays?.includes(getIsoWeekday(date))) return 'rest';
    return 'normal';
  };

  const slotsOf = (date: string, modes: Record<string, DayMode>): StudySlotTemplate[] => {
    const mode = modeOf(date, modes);
    if (examDates[date]?.length || mode === 'rest') return [];
    if (personal) return computePersonalDay(date, mode, personal).slots;
    return getStudySlotsForDate(date, mode, preset);
  };

  const sims = new Map<string, Sim>();
  for (const c of courses)
    for (const chapter of c.chapters) {
      const real = chapterMastery(chapter, state, nowMs);
      const key = lessonKey(c.id, chapter.id);
      sims.set(key, {
        key, courseId: c.id, chapter, real, level: real.level, last: real.lastStudied, studyDays: real.studyDays, planned: 0,
        peak: real.lastStudied ? real.level / retention(daysBetween(real.lastStudied, today), real.studyDays) : 0,
      });
    }

  /* ---- What really happened ---- */
  const isDone = (date: string, s: PlannedSession) => s.done ?? (state.activity[s.key]?.[date] ?? 0) >= SESSION_POINTS;
  const isOver = (date: string, slot: StudySlotTemplate) => date < today || (date === today && minutesOf(slot.end) <= nowMin);
  for (const date of dates) {
    if (date > today) break;
    const slots = slotsOf(date, state.dayModes);
    for (const s of state.dayPlans[date]?.slots ?? []) {
      const sim = sims.get(s.key), slot = slots[s.slot];
      if (!sim || !slot) continue;
      if (isDone(date, s)) sim.missed = undefined;
      else if (isOver(date, slot) && !(sim.real.lastStudied && sim.real.lastStudied > date)) sim.missed = date;
    }
  }

  /* ---- Simulation of the coming days ---- */
  const study = (sim: Sim, date: string, minutes: number) => {
    const before = levelOn(sim, date);
    const gain = (minutes / chapterMinutes(sim.chapter)) * TARGET;
    const after = before + gain <= TARGET ? before + gain : Math.max(before, TARGET) + (before + gain - Math.max(before, TARGET)) / 3;
    sim.peak = Math.min(95, after);
    if (sim.last !== date) sim.studyDays++;
    sim.last = date;
    sim.planned++;
    sim.nextDate ??= date;
  };
  const needOf = (id: CourseId, date: string) => {
    let min = 0;
    for (const s of sims.values())
      if (s.courseId === id) min += (Math.max(0, TARGET - levelOn(s, date)) / TARGET) * chapterMinutes(s.chapter);
    return min * FORGETTING;
  };
  const freeMinutes = (from: string, to: string) =>
    dates.reduce((a, d) => a + (d >= from && d < to ? slotsOf(d, state.dayModes).reduce((b, s) => b + (isOver(d, s) ? 0 : s.durationMin), 0) : 0), 0);

  /** Share of the day of each course: first what does not fit after the next exam, then the rest. */
  const shares = (date: string): Map<CourseId, number> => {
    const active = order.filter((id) => date < examDateOf(id));
    const out = new Map<CourseId, number>();
    if (!active.length) return out;
    const [first] = active;
    const time = Math.max(1, freeMinutes(date, examDateOf(first)));
    const must = active.map((id, i) =>
      i === 0 ? needOf(id, date) : Math.max(0, needOf(id, date) - 0.8 * freeMinutes(examDateOf(active[i - 1]), examDateOf(id)))
    );
    const total = must.reduce((a, b) => a + b, 0);
    if (total > time) {
      const own = Math.min(must[0], Math.max(0.6 * time, (time * must[0]) / total));
      const others = total - must[0];
      active.forEach((id, i) => out.set(id, (i === 0 ? own : others ? ((time - own) * must[i]) / others : 0) / time));
    } else {
      const spare = time - total;
      active.forEach((id, i) => out.set(id, (must[i] + spare * (active.length === 1 ? 1 : i === 0 ? 0.3 : 0.7 / (active.length - 1))) / time));
    }
    const left = daysBetween(date, examDateOf(first));
    const floor = left <= 1 ? 1 : left <= 3 ? 0.8 : 0;
    const share = out.get(first)!;
    if (share < floor) active.forEach((id, i) => out.set(id, i === 0 ? floor : (out.get(id)! * (1 - floor)) / (1 - share)));
    return out;
  };

  const credit = new Map<CourseId, number>();
  const pick = (date: string, slot: StudySlotTemplate, used: Set<string>, recallOnly: boolean): Sim | null => {
    const byCredit = order.filter((id) => date < examDateOf(id)).sort((a, b) => (credit.get(b) ?? 0) - (credit.get(a) ?? 0));
    for (const id of byCredit) {
      let best: Sim | null = null, bestScore = -1, newSeen = false;
      for (const s of sims.values()) {
        if (s.courseId !== id) continue;
        const isNew = s.planned === 0 && !s.real.started;
        if (isNew && newSeen) continue;
        if (isNew) newSeen = true;
        if (used.has(s.key) || (recallOnly && isNew)) continue;
        if (
          levelOn(s, date) >= TARGET &&
          s.last &&
          daysBetween(s.last, date) < Math.min(7, 2 + s.studyDays) &&
          daysBetween(date, examDateOf(id)) > 3
        ) {
          continue;
        }
        let score: number;
        if (isNew) score = slot.isEvening ? 0.55 : 0.9;
        else {
          const gone = s.last ? daysBetween(s.last, date) : 3;
          const spacing = gone < 1 ? 0.15 : gone === 1 ? 0.8 : gone <= 4 ? 1.3 : 1.2;
          const gap = Math.max(0, TARGET - levelOn(s, date)) / TARGET;
          const difficult = s.real.difficult && s.planned === 0;
          score =
            (1.5 * gap * (s.studyDays <= 1 ? 1.6 : 1) + (100 - levelOn(s, date)) / 1000) *
            spacing *
            chapterWeight(id, s.chapter.id, s.chapter.weight, config.chapterWeights);
          if (difficult) score *= 1.5;
          if (slot.isEvening) score *= 1.5;
        }
        if (s.missed && s.planned === 0) score *= 1.4;
        if (score > bestScore) { best = s; bestScore = score; }
      }
      if (best) return best;
    }
    return null;
  };

  const purposeOf = (s: Sim, date: string, slot: StudySlotTemplate, recallOnly: boolean): StudyPurpose => {
    if (recallOnly) return 'review';
    const level = levelOn(s, date);
    if (s.real.difficult && s.planned === 0) return 'reinforce';
    if (s.real.toCheck && s.planned === 0) return 'practice';
    if (level < 30) return 'learn';
    if (courseById.get(s.courseId)?.exam.format === 'Oral' && level >= 45 && daysBetween(date, examDateOf(s.courseId)) <= 4) return 'oral-prep';
    if (slot.isEvening || level >= 65) return 'review';
    return 'practice';
  };

  const reasonOf = (s: Sim, date: string): string => {
    const left = daysBetween(date, examDateOf(s.courseId));
    const exam = left === 1 ? 'exam tomorrow' : `exam in ${left} days`;
    if (s.planned > 0) {
      const gone = daysBetween(s.last!, date);
      return `Spaced review, ${gone === 1 ? '1 day' : `${gone} days`} after the last session · ${exam}`;
    }
    const m = s.real, why: string[] = [];
    if (s.missed) why.push(`missed on ${formatShortDate(s.missed)}`);
    if (m.difficult && m.quizAnswered >= 4 && m.quizAccuracy! < 60) why.push(`quiz at ${m.quizAccuracy}%`);
    if (m.failedExercises) why.push(`${m.failedExercises} failed exercise${m.failedExercises > 1 ? 's' : ''}`);
    if (m.rating !== undefined && m.rating < 50) why.push(`you rated it ${m.rating}%`);
    if (m.recurring) why.push(`${m.recurring} point${m.recurring > 1 ? 's keep' : ' keeps'} coming back`);
    if (m.toCheck) why.push('studied, not checked yet');
    if (!why.length && m.openErrors) why.push(`${m.openErrors} question${m.openErrors > 1 ? 's' : ''} to redo`);
    if (!m.started) why.push('not started yet');
    else if (m.checked && why.length < 2) why.push(`level ${m.level}%, target ${TARGET}%`);
    const text = [...why.slice(0, 2), exam].join(' · ');
    return text[0].toUpperCase() + text.slice(1);
  };

  /* ---- Days ---- */
  const feelings: { date: string; value: number }[] = [];
  const planned = new Map<CourseId, number>();
  let toFreeze: StudyPlan['toFreeze'];

  const blockOf = (date: string, slot: StudySlotTemplate, s: PlannedSession): ScheduleBlock => {
    const sim = sims.get(s.key)!;
    const done = date <= today && isDone(date, s);
    return {
      id: `${date}-s${s.slot + 1}`, start: slot.start, end: slot.end, durationMin: slot.durationMin, kind: 'study',
      courseId: sim.courseId, chapterId: sim.chapter.id, chapterNum: sim.chapter.num, title: sim.chapter.title,
      subtitle: SUBTITLES[s.purpose], purpose: s.purpose, adaptiveReason: s.reason,
      slot: s.slot, done, missed: !done && isOver(date, slot), pinned: s.pinned,
    };
  };

  const days = dates.map((date, dayIndex): DailySchedule => {
    const feedback = state.dayFeedbacks[date];
    const exams = examDates[date];
    const hasExam = !!exams?.length;
    const mode: DayMode = modeOf(date, state.dayModes);
    const [f2, f1] = [feelings[feelings.length - 2], feelings[feelings.length - 1]];
    // Fatigue fades: a check-in older than two days says nothing about this one.
    const recoveryMode =
      mode === 'normal' && !hasExam && !!f1 && daysBetween(f1.date, date) <= 2 &&
      (f1.value < 45 || (f1.value < 60 && !!f2 && f2.value < 60));
    if (feedback) feelings.push({ date, value: feedback.dayFeeling });
    const base = { date, dayIndex, totalDays: dates.length, mode, recoveryMode, feedback };

    if (hasExam) {
      const firstExam = exams[0];
      const pool = [...sims.values()].filter((s) => s.courseId === firstExam.courseId).sort((a, b) => levelOn(a, date) - levelOn(b, date));
      const warmUp = pool.slice(0, 2).map((s) => ({ chapterId: s.chapter.id, chapterNum: s.chapter.num, title: s.chapter.title }));
      return {
        ...base,
        isExamDay: true,
        examCourseId: firstExam.courseId,
        blocks: buildExamDayBlocks(date, exams, warmUp),
        adaptiveNote: exams.length > 1 ? `${exams.length} exams today: pace yourself and rest between them.` : 'Exam day: a short recap, then rest before the exam.',
      };
    }

    const slots = slotsOf(date, state.dayModes);
    const stored = state.dayPlans[date];
    const sessions: PlannedSession[] = (stored?.slots ?? []).filter((s) => slots[s.slot] && sims.has(s.key));

    if (date >= today && slots.length) {
      const share = shares(date);
      const dayMin = slots.reduce((a, s) => a + (isOver(date, s) ? 0 : s.durationMin), 0);
      for (const [id, x] of share) credit.set(id, (credit.get(id) ?? 0) + x * dayMin);
      const pinned = Object.entries(state.pins[date] ?? {}).filter(([, key]) => sims.has(key) && date < examDateOf(sims.get(key)!.courseId));
      const used = new Set([...sessions.map((s) => s.key), ...pinned.map(([, key]) => key)]);
      slots.forEach((slot, i) => {
        if (isOver(date, slot)) return;
        let s = sessions.find((x) => x.slot === i);
        if (!s && !stored?.frozen) {
          const recallOnly = recoveryMode && (!!slot.isEvening || i === slots.length - 1);
          const pin = pinned.find(([n]) => Number(n) === i)?.[1];
          const sim = pin ? sims.get(pin)! : pick(date, slot, used, recallOnly) ?? pick(date, slot, used, false);
          if (!sim) return;
          s = { slot: i, key: sim.key, purpose: purposeOf(sim, date, slot, recallOnly), reason: pin ? 'You chose this session' : reasonOf(sim, date), ...(pin ? { pinned: true } : {}) };
          sessions.push(s);
          used.add(sim.key);
        }
        if (!s) return;
        const sim = sims.get(s.key)!;
        credit.set(sim.courseId, (credit.get(sim.courseId) ?? 0) - slot.durationMin);
        planned.set(sim.courseId, (planned.get(sim.courseId) ?? 0) + slot.durationMin);
        if (!isDone(date, s)) study(sim, date, slot.durationMin);
      });
      sessions.sort((a, b) => a.slot - b.slot);
      if (date === today && !stored?.frozen) toFreeze = { date, plan: { frozen: true, slots: sessions } };
    }

    const blocks: (ScheduleBlock | undefined)[] = slots.map((slot, i) => {
      const s = sessions.find((x) => x.slot === i);
      return s && blockOf(date, slot, s);
    });
    const missed = blocks.filter((b) => b?.missed).length;
    const adaptiveNote =
      mode === 'rest' ? 'Rest day: the sessions move to the other days.'
      : date < today && !sessions.length ? 'No session was recorded for this day.'
      : date < today && missed ? `${missed} missed session${missed > 1 ? 's' : ''}: already planned again on the next days.`
      : recoveryMode ? 'Your last check-in was low: the day ends with light recall only.'
      : undefined;
    return {
      ...base,
      isExamDay: false,
      blocks: personal
        ? assemblePersonalBlocks(date, computePersonalDay(date, mode, personal).fixedBlocks, blocks, personal.dayEnd)
        : makeFixedBlocks(date, mode, blocks, preset),
      adaptiveNote,
    };
  });

  /* ---- Outlook ---- */
  const chapters: ChapterOutlook[] = [...sims.values()].map((s) => ({
    key: s.key, courseId: s.courseId, chapter: s.chapter, mastery: s.real, nextDate: s.nextDate,
    projected: Math.round(levelOn(s, examDateOf(s.courseId))),
  }));
  const outlook = courses.map((c): CourseOutlook => {
    const list = chapters.filter((x) => x.courseId === c.id);
    const weight = (x: ChapterOutlook) => chapterWeight(c.id, x.chapter.id, x.chapter.weight, config.chapterWeights);
    const totalWeight = list.reduce((a, x) => a + weight(x), 0);
    const mean = (f: (x: ChapterOutlook) => number) =>
      totalWeight === 0 ? 0 : Math.round(list.reduce((a, x) => a + weight(x) * f(x), 0) / totalWeight);
    const projected = mean((x) => x.projected);
    const atRisk = list.filter((x) => x.projected < 60).sort((a, b) => a.projected - b.projected);
    const daysLeft = daysBetween(today, examDateOf(c.id));
    const needMin = list.reduce((a, x) => a + (Math.max(0, TARGET - x.mastery.level) / TARGET) * chapterMinutes(x.chapter), 0) * FORGETTING;
    return {
      courseId: c.id, level: mean((x) => x.mastery.level), projected, daysLeft, needMin: Math.round(needMin), plannedMin: planned.get(c.id) ?? 0, atRisk,
      status: daysLeft < 0 ? 'done' : list.length === 0 ? 'on-track' : projected < 60 || atRisk.length > list.length / 4 ? 'late' : projected < 70 || atRisk.length ? 'tight' : 'on-track',
    };
  });

  return { days, toFreeze, courses: outlook, chapters };
}
