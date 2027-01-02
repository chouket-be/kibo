import { TERM_CONFIG, TermConfig } from '../term.config';
import { Chapter, CourseId, CourseMeta } from '../types/course';
import { DailySchedule, DayMode, DayPlan, Pins, PlannedSession, ScheduleBlock, StudyPurpose } from '../types/schedule';
import { planSession } from '../session/steps';
import { sessionMinutes } from './effort';
import { isSelfStudy, studyChapters } from './selfStudy';
import { chapterMastery, chapterMinutes, chapterWeight, dateOf, daysBetween, Evidence, Mastery, retention, SESSION_POINTS, TARGET } from './mastery';
import {
  addDays,
  assemblePersonalBlocks,
  recoverySlot,
  buildExamDayBlocks,
  buildExamDayMap,
  computePersonalDay,
  enumerateDates,
  formatShortDate,
  getIsoWeekday,
  getStudySlotsForDate,
  lessonKey,
  makeFixedBlocks,
  ScheduleLang,
  StudySlotTemplate,
  isTbaExamDate,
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
  /** False while the exam has no date: `daysLeft` then only counts to the end of the period. */
  dated: boolean;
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
  toFreeze?: { date: string; plan: DayPlan; /** Stored plan without any usable session, to replace. */ over?: DayPlan };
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
  holds: number; // minutes of content one session can hold
  missed?: string;
  nextDate?: string;
}

const FORGETTING = 1.2; // extra time for the reviews
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const NOTHING_DONE = { readSections: {}, quizResults: {}, exerciseGrades: {}, sm2Cards: {} };
/** A longer slot does not teach more than the chapter holds. The student's own notes have no known size. */
const holdsOf = (chapter: Chapter) =>
  isSelfStudy(chapter) ? Infinity : sessionMinutes(chapter, planSession(chapter, 'learn', NOTHING_DONE, 0, false));
const SUBTITLES: Record<ScheduleLang, Record<StudyPurpose, string>> = {
  en: {
    learn: 'Read the sections, then do the flashcards',
    practice: 'Exercises first, then the questions of the quiz',
    reinforce: 'Redo your errors, then read the weak sections again',
    review: 'Flashcards and errors, without your notes',
    'oral-prep': 'Explain the chapter aloud, then check with the simulators',
    'exam-warmup': 'Short recap, nothing new',
  },
  fr: {
    learn: 'Lis les sections, puis fais les flashcards',
    practice: 'Exercices d’abord, puis les questions du quiz',
    reinforce: 'Refais tes erreurs, puis relis les sections faibles',
    review: 'Flashcards et erreurs, sans tes notes',
    'oral-prep': 'Explique le chapitre à voix haute, puis vérifie avec les simulateurs',
    'exam-warmup': 'Bref rappel, rien de nouveau',
  },
};

/** For chapters without content in Tiwi. */
const OWN_NOTES: Record<ScheduleLang, Record<StudyPurpose, string>> = {
  en: {
    learn: 'Read your notes, then sum them up on one page',
    practice: 'Do exercises from the course, solutions closed',
    reinforce: 'Go back to what you found hard',
    review: 'Say what you remember, then check your notes',
    'oral-prep': 'Explain the chapter aloud, without your notes',
    'exam-warmup': 'Short recap, nothing new',
  },
  fr: {
    learn: 'Lis tes notes, puis résume-les sur une page',
    practice: 'Fais des exercices du cours, sans regarder les solutions',
    reinforce: 'Reprends ce qui t’a semblé difficile',
    review: 'Dis ce dont tu te souviens, puis vérifie dans tes notes',
    'oral-prep': 'Explique le chapitre à voix haute, sans tes notes',
    'exam-warmup': 'Bref rappel, rien de nouveau',
  },
};

/** A chapter without flashcards is not told to do them. */
const NO_CARDS: Record<ScheduleLang, Partial<Record<StudyPurpose, string>>> = {
  en: { learn: 'Read the sections, then check what you remember', review: 'Recall it without your notes' },
  fr: { learn: 'Lis les sections, puis vérifie ce que tu as retenu', review: 'Fais le rappel sans tes notes' },
};

const PLAN_TEXT = {
  en: {
    dateLocale: 'en-GB',
    examTomorrow: 'exam tomorrow',
    examInDays: (n: number) => `exam in ${n} days`,
    spacedReview: (gone: number, exam: string) =>
      [`Spaced review, ${gone === 1 ? '1 day' : `${gone} days`} after the last session`, exam].filter(Boolean).join(' · '),
    missedOn: (d: string) => `missed on ${d}`,
    quizAt: (pct: number) => `quiz at ${pct}%`,
    failedEx: (n: number) => `${n} failed exercise${n > 1 ? 's' : ''}`,
    ratedPct: (pct: number) => `you rated it ${pct}%`,
    toRedo: (n: number) => `${n} question${n > 1 ? 's' : ''} to redo`,
    recurring: (n: number) => `${n} point${n > 1 ? 's keep' : ' keeps'} coming back`,
    toCheck: 'studied, not checked yet',
    partlyRead: 'reading started, not checked yet',
    notStarted: 'not started yet',
    levelTarget: (lv: number, target: number) => `level ${lv}%, target ${target}%`,
    multiExamNote: (n: number) => `${n} exams today: pace yourself and rest between them.`,
    singleExamNote: 'Exam day: a short recap, then rest before the exam.',
    singleExamNoWarmup: 'Exam day: rest before the exam if you can.',
    examNothingKnown: 'Exam day: no chapter of this course has been worked on yet, so there is nothing to recall.',
    optionalRecall: 'Optional, only once you have recovered: a short recall for tomorrow’s exam',
    userChose: 'You chose this session',
    restNote: 'Rest day: the sessions move to the other days.',
    noSessionNote: 'No session was recorded for this day.',
    missedNote: (n: number) => `${n} missed session${n > 1 ? 's' : ''}: already planned again on the next days.`,
    recoveryNote: 'Your last check-in was low: the day ends with light recall only.',
  },
  fr: {
    dateLocale: 'fr-FR',
    examTomorrow: 'examen demain',
    examInDays: (n: number) => `examen dans ${n} jours`,
    spacedReview: (gone: number, exam: string) =>
      [`Révision espacée, ${gone === 1 ? '1 jour' : `${gone} jours`} après la dernière session`, exam].filter(Boolean).join(' · '),
    missedOn: (d: string) => `manqué le ${d}`,
    quizAt: (pct: number) => `quiz à ${pct}\u00a0%`,
    failedEx: (n: number) => `${n} exercice${n > 1 ? 's' : ''} échoué${n > 1 ? 's' : ''}`,
    ratedPct: (pct: number) => `évalué à ${pct}\u00a0%`,
    toRedo: (n: number) => `${n} question${n > 1 ? 's' : ''} à refaire`,
    recurring: (n: number) => `${n} point${n > 1 ? 's reviennent' : ' revient'} souvent`,
    toCheck: 'étudié, pas encore vérifié',
    partlyRead: 'lecture commencée, pas encore vérifiée',
    notStarted: 'pas encore commencé',
    levelTarget: (lv: number, target: number) => `niveau ${lv}\u00a0%, objectif ${target}\u00a0%`,
    multiExamNote: (n: number) => `${n} examens aujourd’hui\u00a0: gère ton rythme et repose-toi entre les épreuves.`,
    singleExamNote: 'Jour d’examen\u00a0: un bref rappel, puis du repos avant l’épreuve.',
    singleExamNoWarmup: 'Jour d’examen\u00a0: repose-toi avant l’épreuve si tu peux.',
    examNothingKnown: 'Jour d’examen\u00a0: aucun chapitre de ce cours n’a encore été travaillé, il n’y a donc rien à rappeler.',
    optionalRecall: 'Facultatif, seulement après avoir récupéré\u00a0: un bref rappel pour l’examen de demain',
    userChose: 'Tu as choisi cette session',
    restNote: 'Jour de repos\u00a0: les sessions sont reportées sur les autres jours.',
    noSessionNote: 'Aucune session enregistrée pour cette journée.',
    missedNote: (n: number) => `${n} session${n > 1 ? 's' : ''} manquée${n > 1 ? 's' : ''}\u00a0: déjà replanifiée${n > 1 ? 's' : ''} les jours suivants.`,
    recoveryNote: 'Ton dernier bilan était bas\u00a0: la journée se termine par un rappel léger.',
  },
} as const;

const levelOn = (s: Sim, date: string) => (s.last ? s.peak * retention(daysBetween(s.last, date), s.studyDays) : s.level);

/** A pin that keeps a session slot empty: the student removed that session. */
export const FREE_SLOT = '-';

function placed(
  sessions: PlannedSession[], slots: StudySlotTemplate[], pins: Pins[string], frozen: boolean,
  done: (s: PlannedSession) => boolean, over: (end: string) => boolean,
): PlannedSession[] {
  const occupied = new Set<number>();
  const free = (i: number, key?: string) =>
    !occupied.has(i) && pins[i] !== FREE_SLOT && (frozen || !pins[i] || pins[i] === key);
  const kept: PlannedSession[] = [];
  const keep = (s: PlannedSession, i: number) => {
    occupied.add(i);
    kept.push(i === s.slot ? s : { ...s, slot: i });
  };
  const timed: PlannedSession[] = [];
  for (const s of sessions) {
    if (s.start) timed.push(s);
    else if (slots[s.slot] && free(s.slot, s.key)) keep(s, s.slot);
  }
  timed.sort((a, b) => a.start!.localeCompare(b.start!));

  const finished: PlannedSession[] = [], waiting: PlannedSession[] = [];
  for (const s of timed) {
    if (done(s)) {
      finished.push(s);
    } else {
      const i = slots.findIndex((slot, n) => free(n, s.key) && slot.end > s.start!);
      if (i >= 0) keep(s, i);
      else waiting.push(s);
    }
  }

  if (waiting.length) {
    // When the evening disappears, keep the latest live slots and the original chapter order.
    const available: number[] = [];
    for (let i = slots.length - 1; i >= 0 && available.length < waiting.length; i--) {
      if (free(i) && !over(slots[i].end)) available.push(i);
    }
    for (let i = 0; i < available.length; i++) keep(waiting[i], available[available.length - 1 - i]);
  }

  for (const s of finished) {
    let i = slots.findIndex((slot, n) => free(n, s.key) && slot.end > s.start!);
    if (i < 0) {
      for (let n = slots.length - 1; n >= 0; n--) {
        if (free(n, s.key)) { i = n; break; }
      }
    }
    if (i >= 0) keep(s, i);
  }
  return kept;
}

/** Rebase an edit to the places the student sees, without writing back a passive timetable change. */
export function shownPlan(plan: DayPlan, day: DailySchedule): PlannedSession[] {
  const shown = day.blocks.filter((b) => b.slot !== undefined);
  return plan.slots.map((s) => {
    const matches = (b: ScheduleBlock) => lessonKey(b.courseId!, b.chapterId!) === s.key;
    let i = shown.findIndex((b) => matches(b) && b.slot === s.slot && (!s.start || s.start === b.start));
    if (i < 0) i = shown.findIndex(matches);
    // A timed session without a block must not share the edit target's index.
    if (i < 0) return s.start ? { ...s, slot: -1 } : s;
    const [b] = shown.splice(i, 1);
    return { ...s, slot: b.slot!, start: b.start, end: s.end && s.end > b.end ? s.end : b.end };
  });
}

export function buildPlan(
  courses: CourseMeta[],
  state: PlannerState,
  nowMs: number,
  config: Pick<TermConfig, 'period' | 'schedulePreset' | 'personalSchedule' | 'chapterWeights'> = TERM_CONFIG,
  lang: ScheduleLang = 'en'
): StudyPlan {
  const tx = PLAN_TEXT[lang];
  const subtitles = SUBTITLES[lang];
  const period = config.period;
  const preset = config.schedulePreset ?? 'blocus';
  const personal = config.personalSchedule;
  const today = dateOf(nowMs);
  const now = new Date(nowMs);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dates = enumerateDates(period.start, period.end);
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const { examDates, courseExamDate } = buildExamDayMap(courses, period.end, lang);
  const examDateOf = (id: CourseId) => courseExamDate[id] ?? period.end;
  const isDated = (id: CourseId) => !isTbaExamDate(courseById.get(id)?.exam.dateIso);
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
    if (personal) return computePersonalDay(date, mode, personal, lang).slots;
    return getStudySlotsForDate(date, mode, preset);
  };

  const sims = new Map<string, Sim>();
  for (const c of courses)
    for (const chapter of studyChapters(c)) {
      const real = chapterMastery(chapter, state, nowMs);
      const key = lessonKey(c.id, chapter.id);
      sims.set(key, {
        key, courseId: c.id, chapter, real, level: real.level, last: real.lastStudied, studyDays: real.studyDays, planned: 0,
        holds: holdsOf(chapter),
        peak: real.lastStudied ? real.level / retention(daysBetween(real.lastStudied, today), real.studyDays) : 0,
      });
    }

  /* ---- What really happened ---- */
  const isDone = (date: string, s: PlannedSession) => s.done ?? (state.activity[s.key]?.[date] ?? 0) >= SESSION_POINTS;
  const isOver = (date: string, end: string) => date < today || (date === today && minutesOf(end) <= nowMin);
  const isMissed = (date: string, slot: StudySlotTemplate, s: PlannedSession) =>
    isOver(date, slot.end) && (!s.end || isOver(date, s.end));
  const positions = (date: string, slots: StudySlotTemplate[]) => {
    const saved = state.dayPlans[date];
    if (!saved?.slots.length || !slots.length) return [];
    return placed(saved.slots.filter((s) => sims.has(s.key)), slots, state.pins[date] ?? {}, saved.frozen,
      (s) => isDone(date, s), (end) => isOver(date, end));
  };
  for (const date of dates) {
    if (date > today) break;
    if (!state.dayPlans[date]?.slots.length) continue;
    const slots = slotsOf(date, state.dayModes);
    for (const s of positions(date, slots)) {
      const sim = sims.get(s.key)!;
      if (isDone(date, s)) sim.missed = undefined;
      else if (isMissed(date, slots[s.slot], s) && !(sim.real.lastStudied && sim.real.lastStudied > date)) sim.missed = date;
    }
  }

  /* ---- Simulation of the coming days ---- */
  const study = (sim: Sim, date: string, minutes: number) => {
    const before = levelOn(sim, date);
    const gain = (Math.min(minutes, sim.holds) / chapterMinutes(sim.chapter)) * TARGET;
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
    dates.reduce((a, d) => a + (d >= from && d < to ? slotsOf(d, state.dayModes).reduce((b, s) => b + (isOver(d, s.end) ? 0 : s.durationMin), 0) : 0), 0);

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
  /** Chapters of the sessions removed from the day being planned. */
  const skipped = new Set<string>();
  const pick = (date: string, slot: StudySlotTemplate, used: Set<string>, recallOnly: boolean): Sim | null => {
    const byCredit = order.filter((id) => date < examDateOf(id)).sort((a, b) => (credit.get(b) ?? 0) - (credit.get(a) ?? 0));
    for (const id of byCredit) {
      let best: Sim | null = null, bestScore = -1, newSeen = false;
      for (const s of sims.values()) {
        if (s.courseId !== id || skipped.has(s.key)) continue;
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
    // Without a date, the end of the period only orders the work: it is not a countdown
    const exam = isDated(s.courseId) ? (left === 1 ? tx.examTomorrow : tx.examInDays(left)) : '';
    if (s.planned > 0) {
      const gone = daysBetween(s.last!, date);
      return tx.spacedReview(gone, exam);
    }
    const m = s.real, why: string[] = [];
    if (s.missed) why.push(tx.missedOn(formatShortDate(s.missed, tx.dateLocale)));
    if (m.difficult && m.quizAnswered >= 4 && m.quizAccuracy! < 60) why.push(tx.quizAt(m.quizAccuracy!));
    if (m.failedExercises) why.push(tx.failedEx(m.failedExercises));
    if (m.rating !== undefined && m.rating < 50) why.push(tx.ratedPct(m.rating));
    if (m.recurring) why.push(tx.recurring(m.recurring));
    if (m.toCheck) why.push(tx.toCheck);
    if (!why.length && m.openErrors) why.push(tx.toRedo(m.openErrors));
    if (!m.started) why.push(tx.notStarted);
    else if (m.checked && why.length < 2) why.push(tx.levelTarget(m.level, TARGET));
    else if (!why.length) why.push(tx.partlyRead);
    const text = [...why.slice(0, 2), exam].filter(Boolean).join(' · ');
    return text[0].toUpperCase() + text.slice(1);
  };

  /** A future study slot is not evidence that the student knows the chapter. */
  const recallPool = (courseId: CourseId, date: string) =>
    [...sims.values()]
      .filter((s) => s.courseId === courseId && s.real.started)
      .sort((a, b) => levelOn(a, date) - levelOn(b, date))
      .map((s) => ({ chapterId: s.chapter.id, chapterNum: s.chapter.num, title: s.chapter.title }));

  /** On an exam day with another exam the next day: a recall after recovery, if rest was not asked for. */
  const optionalOn = (date: string, blocks: ScheduleBlock[]): ScheduleBlock | undefined => {
    const next = examDates[addDays(date, 1)]?.[0];
    if (!next || date < today || state.dayModes[date] === 'rest' || personal?.restWeekdays?.includes(getIsoWeekday(date))) return;
    const chapter = recallPool(next.courseId, date)[0];
    const slot = chapter && recoverySlot(blocks, personal);
    if (!slot || (date === today && minutesOf(slot.end) <= nowMin)) return;
    return {
      id: `${date}-opt`, ...slot, durationMin: minutesOf(slot.end) - minutesOf(slot.start), kind: 'study',
      courseId: next.courseId, ...chapter, subtitle: tx.optionalRecall, purpose: 'exam-warmup',
    };
  };

  /* ---- Days ---- */
  const feelings: { date: string; value: number }[] = [];
  const planned = new Map<CourseId, number>();
  let toFreeze: StudyPlan['toFreeze'];

  const blockOf = (date: string, slot: StudySlotTemplate, s: PlannedSession): ScheduleBlock => {
    const sim = sims.get(s.key)!;
    const done = date <= today && isDone(date, s);
    const rated = date <= today && state.dayFeedbacks[date]?.lessons[s.key] !== undefined;
    return {
      id: `${date}-s${s.slot + 1}`, start: slot.start, end: slot.end, durationMin: slot.durationMin, kind: 'study',
      courseId: sim.courseId, chapterId: sim.chapter.id, chapterNum: sim.chapter.num, title: sim.chapter.title,
      subtitle: isSelfStudy(sim.chapter) ? OWN_NOTES[lang][s.purpose] : (!sim.chapter.flashcards.length && NO_CARDS[lang][s.purpose]) || subtitles[s.purpose],
      purpose: s.purpose,
      adaptiveReason: done || rated ? undefined : s.reason,
      slot: s.slot, done, missed: !done && isMissed(date, slot, s), pinned: s.pinned,
    };
  };

  const days = dates.map((date, dayIndex): DailySchedule => {
    const feedback = state.dayFeedbacks[date];
    const exams = examDates[date];
    const hasExam = !!exams?.length;
    const mode: DayMode = modeOf(date, state.dayModes);
    const [f2, f1] = [feelings[feelings.length - 2], feelings[feelings.length - 1]];
    // Fatigue fades: a check-in older than two days says nothing about this one.
    const tired = !!f1 && daysBetween(f1.date, date) <= 2 && (f1.value < 45 || (f1.value < 60 && !!f2 && f2.value < 60));
    const recoveryMode = mode === 'normal' && !hasExam && tired;
    if (feedback) feelings.push({ date, value: feedback.dayFeeling });
    const base = { date, dayIndex, totalDays: dates.length, mode, recoveryMode, feedback };

    if (hasExam) {
      const firstExam = exams[0];
      const warmUp = recallPool(firstExam.courseId, date).slice(0, 2);
      const blocks = buildExamDayBlocks(date, exams, warmUp, lang, personal);
      const optional = exams.length === 1 && !tired ? optionalOn(date, blocks) : undefined;
      return {
        ...base,
        ...(optional ? { optional } : {}),
        isExamDay: true,
        examCourseId: firstExam.courseId,
        blocks,
        adaptiveNote: exams.length > 1 ? tx.multiExamNote(exams.length)
          : !warmUp.length ? tx.examNothingKnown
          : !blocks.some((b) => b.kind === 'study') ? tx.singleExamNoWarmup
          : tx.singleExamNote,
      };
    }

    const slots = slotsOf(date, state.dayModes);
    const stored = state.dayPlans[date];
    const sessions = positions(date, slots);
    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (s.reasonLang && s.reasonLang !== lang) {
        sessions[i] = { ...s, reason: s.pinned ? tx.userChose : reasonOf(sims.get(s.key)!, date), reasonLang: lang };
      }
    }

    // A displaced session does not thaw the day; a plan for removed courses only does.
    const frozen = !!stored?.frozen && (sessions.length > 0 || stored.slots.some((s) => s.done || (s.start && sims.has(s.key))));

    if (date >= today && slots.length) {
      const share = shares(date);
      const dayMin = slots.reduce((a, s) => a + (isOver(date, s.end) ? 0 : s.durationMin), 0);
      for (const [id, x] of share) credit.set(id, (credit.get(id) ?? 0) + x * dayMin);
      const pinned = Object.entries(state.pins[date] ?? {}).filter(([, key]) => sims.has(key) && date < examDateOf(sims.get(key)!.courseId));
      const used = new Set([...sessions.map((s) => s.key), ...pinned.map(([, key]) => key)]);
      skipped.clear();
      slots.forEach((slot, i) => {
        if (isOver(date, slot.end)) return;
        if (state.pins[date]?.[i] === FREE_SLOT) {
          // What would have gone there does not move to another slot
          const dropped = pick(date, slot, used, false);
          if (dropped) skipped.add(dropped.key);
          return;
        }
        let s = sessions.find((x) => x.slot === i);
        if (!s && !frozen) {
          const recallOnly = recoveryMode && (!!slot.isEvening || i === slots.length - 1);
          const pin = pinned.find(([n]) => Number(n) === i)?.[1];
          const sim = pin ? sims.get(pin)! : pick(date, slot, used, recallOnly) ?? pick(date, slot, used, false);
          if (!sim) return;
          s = { slot: i, key: sim.key, purpose: purposeOf(sim, date, slot, recallOnly), reason: pin ? tx.userChose : reasonOf(sim, date), reasonLang: lang, ...(pin ? { pinned: true } : {}) };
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
      if (date === today && !frozen && sessions.length) {
        const saved: PlannedSession[] = sessions.map((s) => {
          const slot = slots[s.slot];
          return { ...s, start: slot.start, end: s.end && s.end > slot.end ? s.end : slot.end };
        });
        // A student editing a crowded day must keep completion evidence for any session that no longer fits.
        for (const s of stored?.slots ?? []) {
          if (s.start && s.done && !saved.some((kept) => kept.key === s.key)) saved.push(s);
        }
        toFreeze = { date, plan: { frozen: true, slots: saved }, over: stored };
      }
    }

    const blocks: (ScheduleBlock | undefined)[] = slots.map((slot, i) => {
      const s = sessions.find((x) => x.slot === i);
      return s && blockOf(date, slot, s);
    });
    const missed = blocks.filter((b) => b?.missed).length;
    const adaptiveNote =
      mode === 'rest' ? tx.restNote
      : date < today && !sessions.length ? tx.noSessionNote
      : date < today && missed ? tx.missedNote(missed)
      : recoveryMode ? tx.recoveryNote
      : undefined;
    const freed = date >= today
      ? slots.flatMap((slot, i) => (state.pins[date]?.[i] === FREE_SLOT ? [{ slot: i, start: slot.start, end: slot.end }] : []))
      : [];
    return {
      ...base,
      ...(freed.length ? { freed } : {}),
      isExamDay: false,
      blocks: personal
        ? assemblePersonalBlocks(date, computePersonalDay(date, mode, personal, lang).fixedBlocks, blocks, personal.dayEnd, lang)
        : makeFixedBlocks(date, mode, blocks, preset, lang),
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
      courseId: c.id, level: mean((x) => x.mastery.level), projected, daysLeft, needMin: Math.round(needMin), plannedMin: planned.get(c.id) ?? 0, atRisk, dated: isDated(c.id),
      status: daysLeft < 0 ? 'done' : list.length === 0 ? 'on-track' : projected < 60 || atRisk.length > list.length / 4 ? 'late' : projected < 70 || atRisk.length ? 'tight' : 'on-track',
    };
  });

  return { days, toFreeze, courses: outlook, chapters };
}
