import { TERM_CONFIG } from '../term.config';
import { Chapter, CourseId } from '../types/course';
import { DayFeedback, DayPlan } from '../types/schedule';
import type { Attempt, ExerciseGradeResult, QuizResult, Sm2State } from '../store/state';

/** Everything the student did, as stored. The level of a chapter depends on nothing else. */
export interface Evidence {
  readSections: Record<string, boolean>;
  quizResults: Record<string, QuizResult>;
  exercisesDone: Record<string, boolean>;
  exerciseGrades: Record<string, ExerciseGradeResult>;
  sm2Cards: Record<string, Sm2State>;
  dayFeedbacks: Record<string, DayFeedback>;
  /** `${courseId}:${chapterId}` -> `YYYY-MM-DD` -> points (card or question 1, section 2, exercise 3) */
  activity: Record<string, Record<string, number>>;
  dayPlans: Record<string, DayPlan>;
  attempts?: Record<string, Attempt>;
}

const HOUR = 3600_000;
export const DAY = 24 * HOUR;
export const TARGET = 80;
/** Points of activity in one day after which a planned session counts as done. */
export const SESSION_POINTS = 6;
const CONFIRM_AFTER = 12 * HOUR;

export const dateOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY);

/* ---------- Error notebook ---------- */

/** A missed question stays open until a correct answer given at least 12 hours after the last miss. */
export function nextQuizResult(prev: QuizResult | undefined, correct: boolean, now: number): QuizResult {
  const attempts = (prev?.attempts ?? 0) + 1;
  if (!correct) return { correct, attempts, lastAnswered: now, missedAt: now };
  const missedAt = prev?.missedAt ?? (prev && !prev.correct ? prev.lastAnswered : undefined);
  const stillOpen = missedAt !== undefined && now - missedAt < CONFIRM_AFTER;
  return { correct, attempts, lastAnswered: now, ...(stillOpen ? { missedAt } : {}) };
}
export const isOpenError = (r?: QuizResult): boolean => !!r && (!r.correct || r.missedAt !== undefined);
export const isErrorDue = (r: QuizResult | undefined, now: number): boolean =>
  isOpenError(r) && (!r!.correct || now - r!.missedAt! >= CONFIRM_AFTER);
/** A failed exercise comes back the next day, one done with help two days later. */
export const isExerciseDue = (g: ExerciseGradeResult | undefined, now: number): boolean =>
  !!g && g.grade !== 'alone' && now - g.at >= (g.grade === 'failed' ? CONFIRM_AFTER : 2 * DAY);

/* ---------- Level of a chapter ---------- */

/** Part of the knowledge left after some days without study. More study days = slower forgetting. */
export function retention(days: number, studyDays: number): number {
  const rate = [0.06, 0.06, 0.04, 0.025][studyDays] ?? 0.015;
  return Math.max(0.5, Math.exp(-rate * Math.max(0, days)));
}

export interface Mastery {
  level: number; // 0..100
  started: boolean;
  studyDays: number;
  lastStudied?: string;
  quizAccuracy?: number; // 0..100, questions answered only
  quizAnswered: number;
  failedExercises: number;
  openErrors: number;
  rating?: number;
  /** The results show a real difficulty, not only missing work. */
  difficult: boolean;
}

const EX_SCORE = { alone: 1, help: 0.6, failed: 0 } as const;
const RECENT = 5;
const passed = (score: number) => score >= 0.4;

export function chapterMastery(ch: Chapter, e: Evidence, now: number): Mastery {
  const base = `${ch.courseId}:${ch.id}`;
  const id = (x: string) => `${base}:${x}`;
  const today = dateOf(now);
  const days = new Set<string>();
  const successes = new Set<string>(); // only these slow or reset forgetting
  const note = (score: number, at: number) => {
    const date = dateOf(at);
    days.add(date);
    if (passed(score)) successes.add(date);
  };
  for (const [d, points] of Object.entries(e.activity[base] ?? {})) if (points >= 3) days.add(d);

  // Reading
  const read = ch.sections.filter((s) => e.readSections[id(s.id)]).length;

  // Quiz
  const quiz: { score: number; at: number }[] = [];
  let openErrors = 0;
  for (const q of ch.quiz) {
    const r = e.quizResults[id(q.id)];
    if (!r) continue;
    if (isOpenError(r)) openErrors++;
    const score = !r.correct ? 0 : r.missedAt !== undefined ? 0.5 : r.attempts === 1 ? 1 : 0.85;
    note(score, r.lastAnswered);
    quiz.push({ score, at: r.lastAnswered });
  }

  // Flashcards: each card has its own forgetting curve
  let cards = 0, seen = 0, known = 0;
  for (const c of ch.flashcards) {
    const s = e.sm2Cards[id(c.id)];
    if (!s) continue;
    seen++;
    const score = [0, 0.6, 0.85][s.reps] ?? 1;
    note(score, s.lastReviewed);
    if (passed(score)) known++;
    cards += score * Math.pow(0.9, (now - s.lastReviewed) / DAY / Math.max(0.5, s.interval));
  }

  // Course exercises: one result each, the latest of the student's grade and the assistant's mark
  const attempts = e.attempts ?? {};
  const courseKeys = new Set(ch.exercises.map((x) => id(x.id)));
  const marked = (a: Attempt) => ({ score: a.help ? a.score * 0.6 : a.score, at: a.at });
  const exercises: { score: number; at: number }[] = [];
  for (const key of courseKeys) {
    const g = e.exerciseGrades[key], a = attempts[key];
    if (a && !(g && g.at > a.at)) exercises.push(marked(a));
    else if (g) exercises.push({ score: EX_SCORE[g.grade], at: g.at });
    else if (e.exercisesDone[key]) exercises.push({ score: 0.7, at: 0 }); // solved before the grades existed
  }
  // Exercises written by the assistant: the last five count, and never stand in for a course exercise
  const mine = Object.entries(attempts).filter(([k]) => k.startsWith(`${base}:`));
  const generated = mine.filter(([k]) => !courseKeys.has(k)).map(([, a]) => marked(a))
    .sort((a, b) => b.at - a.at).slice(0, RECENT);
  exercises.push(...generated);
  for (const r of exercises) if (r.at) note(r.score, r.at);
  // Without course exercises, one good generated answer alone does not complete a chapter
  const exTotal = ch.exercises.length ? ch.exercises.length + generated.length : generated.length && Math.max(3, generated.length);
  const tried = exercises.length;
  const failedExercises = exercises.filter((r) => !passed(r.score)).length;

  // Sessions marked as done, and the student's own rating
  let sessions = 0;
  for (const [d, plan] of Object.entries(e.dayPlans))
    if (plan.slots.some((s) => s.key === base && s.done)) { sessions++; days.add(d); }
  let rating: number | undefined;
  for (const d of Object.keys(e.dayFeedbacks).sort()) {
    const l = e.dayFeedbacks[d].lessons[base];
    if (l) { rating = l.score; days.add(d); }
  }

  const past = [...days].filter((d) => d <= today).sort();
  const lastStudied = past[past.length - 1];
  const proofDays = past.filter((d) => successes.has(d));
  const fade = (date: string | undefined) => (date ? retention(daysBetween(date, today), proofDays.length) : 1);
  const keep = fade(proofDays.at(-1));
  // Each success fades from its own date
  const faded = (list: { score: number; at: number }[]) => list.reduce((sum, r) => sum + r.score * (r.at ? fade(dateOf(r.at)) : keep), 0);
  const solved = (list: { score: number }[]) => list.filter((r) => passed(r.score)).length;

  const parts: [weight: number, total: number, score: number, succeeded: number][] = [
    [0.15, ch.sections.length, read * keep, read],
    [0.3, ch.quiz.length, faded(quiz), solved(quiz)],
    [0.25, ch.flashcards.length, cards, known],
    [0.3, exTotal, faded(exercises), solved(exercises)],
  ];
  let sum = 0, knowledge = 0, coverage = 0;
  for (const [w, total, score, succeeded] of parts) {
    if (!total) continue;
    sum += w;
    knowledge += w * (score / total);
    coverage += w * (succeeded / total);
  }
  knowledge = (100 * knowledge) / (sum || 1);
  coverage /= sum || 1;

  // The rating counts more when there are few results (work on paper), less when there are many.
  let level = knowledge;
  if (rating !== undefined) {
    const w = 0.5 - 0.3 * coverage;
    level = Math.max((1 - w) * knowledge + w * rating * keep, 0);
  }
  if (sessions) level = Math.max(level, Math.min(50, 20 + 15 * sessions) * keep * (rating !== undefined && rating < 50 ? 0.6 : 1));

  const answered = quiz.length;
  const quizAccuracy = answered ? Math.round((100 * quiz.reduce((sum, r) => sum + r.score, 0)) / answered) : undefined;
  return {
    level: Math.round(Math.min(100, level)),
    started: read + answered + seen + tried + sessions > 0 || rating !== undefined,
    studyDays: past.length,
    lastStudied,
    quizAccuracy,
    quizAnswered: answered,
    failedExercises,
    openErrors,
    rating,
    difficult: (answered >= 4 && quizAccuracy! < 60) || failedExercises >= 2 || (rating !== undefined && rating < 50),
  };
}

/* ---------- Effort ---------- */

/** Minutes of work to bring a chapter from zero to the target. */
export const chapterMinutes = (ch: Chapter): number =>
  Math.round((ch.estimatedMinutes ?? 45) * 1.5 + ch.quiz.length * 1.5 + ch.exercises.length * 8 + ch.flashcards.length);

/**
 * Weight of a chapter at the exam. Falls back to TERM_CONFIG.chapterWeights, then 1.
 */
export const chapterWeight = (courseId: CourseId, chapterId: string, explicitWeight?: number): number =>
  explicitWeight ?? TERM_CONFIG.chapterWeights?.[courseId]?.[chapterId] ?? 1;

export function levelLabel(m: Pick<Mastery, 'level' | 'started'>): { label: string; cls: string } {
  if (!m.started) return { label: 'Pas commencé', cls: '' };
  if (m.level < 40) return { label: 'Faible', cls: 'bad' };
  if (m.level < 65) return { label: 'Fragile', cls: 'warn' };
  if (m.level < TARGET) return { label: 'Bon', cls: 'accent' };
  return { label: 'Solide', cls: 'ok' };
}
