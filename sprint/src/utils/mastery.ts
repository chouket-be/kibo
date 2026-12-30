import { TERM_CONFIG } from '../term.config';
import { Chapter, CourseId } from '../types/course';
import { DayFeedback, DayPlan } from '../types/schedule';
import type { Attempt, ExerciseGradeResult, QuizResult, Sm2State } from '../store/useStudyStore';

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

const EX_SCORE = { alone: 1, help: 0.6, failed: 0.15 } as const;
const RECENT = 5;

export function chapterMastery(ch: Chapter, e: Evidence, now: number): Mastery {
  const base = `${ch.courseId}:${ch.id}`;
  const id = (x: string) => `${base}:${x}`;
  const today = dateOf(now);
  const days = new Set<string>();
  for (const [d, points] of Object.entries(e.activity[base] ?? {})) if (points >= 3) days.add(d);

  // Reading
  const read = ch.sections.filter((s) => e.readSections[id(s.id)]).length;

  // Quiz
  let quiz = 0, answered = 0, openErrors = 0;
  for (const q of ch.quiz) {
    const r = e.quizResults[id(q.id)];
    if (!r) continue;
    answered++;
    days.add(dateOf(r.lastAnswered));
    if (isOpenError(r)) openErrors++;
    if (r.correct) quiz += r.missedAt !== undefined ? 0.5 : r.attempts === 1 ? 1 : 0.85;
  }

  // Flashcards: each card has its own forgetting curve
  let cards = 0, seen = 0;
  for (const c of ch.flashcards) {
    const s = e.sm2Cards[id(c.id)];
    if (!s) continue;
    seen++;
    days.add(dateOf(s.lastReviewed));
    const known = [0.2, 0.6, 0.85][s.reps] ?? 1;
    cards += known * Math.pow(0.9, (now - s.lastReviewed) / DAY / Math.max(0.5, s.interval));
  }

  // Exercises: the last five results, on paper or built-in
  const results: { score: number; at: number }[] = [];
  for (const x of ch.exercises) {
    const g = e.exerciseGrades[id(x.id)];
    if (g) results.push({ score: EX_SCORE[g.grade], at: g.at });
    else if (e.exercisesDone[id(x.id)]) results.push({ score: 0.7, at: 0 }); // solved before the grades existed
  }
  for (const [key, a] of Object.entries(e.attempts ?? {}))
    if (key.startsWith(`${base}:`)) results.push({ score: a.help ? a.score * 0.6 : a.score, at: a.at });
  for (const r of results) if (r.at) days.add(dateOf(r.at));
  const recent = results.sort((a, b) => b.at - a.at).slice(0, RECENT);
  const ex = recent.reduce((a, r) => a + r.score, 0);
  const tried = recent.length;
  const failedExercises = recent.filter((r) => r.score < 0.4).length;

  // Sessions marked as done, and the student's own rating
  let sessions = 0;
  for (const [d, plan] of Object.entries(e.dayPlans))
    if (plan.slots.some((s) => s.key === base && s.done)) { sessions++; days.add(d); }
  let rating: number | undefined;
  for (const d of Object.keys(e.dayFeedbacks).sort()) {
    const l = e.dayFeedbacks[d].lessons[base];
    if (l) { rating = l.score; days.add(d); }
  }

  const parts: [weight: number, total: number, score: number, touched: number, forgets: boolean][] = [
    [0.15, ch.sections.length, read, read, true],
    [0.3, ch.quiz.length, quiz, answered, true],
    [0.25, ch.flashcards.length, cards, seen, false],
    // A chapter with few exercises can still be complete; one good answer alone cannot complete it
    [0.3, Math.max(3, tried, Math.min(RECENT, ch.exercises.length)), ex, tried, true],
  ];
  const past = [...days].filter((d) => d <= today).sort();
  const lastStudied = past[past.length - 1];
  const keep = lastStudied ? retention(daysBetween(lastStudied, today), past.length) : 1;
  let sum = 0, knowledge = 0, coverage = 0;
  for (const [w, total, score, touched, forgets] of parts) {
    if (!total) continue;
    sum += w;
    knowledge += w * (score / total) * (forgets ? keep : 1);
    coverage += w * (touched / total);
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

  const quizAccuracy = answered ? Math.round((100 * quiz) / answered) : undefined;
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
