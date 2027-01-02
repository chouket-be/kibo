import { TERM_CONFIG, type TermConfig } from '../term.config';
import { Chapter, CourseId } from '../types/course';
import { warmupActivityKey } from './activity';
import { isSelfStudy } from './selfStudy';
import { DayFeedback, DayPlan } from '../types/schedule';
import type { Attempt, ExerciseGradeResult, QuizResult, Sm2State } from '../store/useStudyStore';

/** Everything the student did, as stored. Only answers and solutions prove knowledge; the rest is effort. */
export interface Evidence {
  readSections: Record<string, boolean>;
  quizResults: Record<string, QuizResult>;
  exercisesDone: Record<string, boolean>;
  exerciseGrades: Record<string, ExerciseGradeResult>;
  sm2Cards: Record<string, Sm2State>;
  dayFeedbacks: Record<string, DayFeedback>;
  /** Chapter key (with ":exam-warmup" for warm-ups) -> date -> points. */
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

/** In-memory snapshot for editing the grade of a single exam response. */
export interface ExamAttempt {
  at: number;
  before: QuizResult | undefined;
}

/** A missed question stays open until a correct answer given at least 12 hours after the last miss. */
export function nextQuizResult(prev: QuizResult | undefined, correct: boolean, attempt: number | ExamAttempt): QuizResult {
  const now = typeof attempt === 'number' ? attempt : attempt.at;
  if (typeof attempt !== 'number' && prev) {
    if (prev.lastAnswered > now) return prev; // A newer answer arrived through sync.
    if (prev.lastAnswered === now) prev = attempt.before;
  }
  const attempts = (prev?.attempts ?? 0) + 1;
  const missedAt = prev?.missedAt ?? (prev && !prev.correct ? prev.lastAnswered : undefined);
  const misses = prev?.misses ?? (missedAt === undefined ? 0 : 1);
  if (!correct) return { correct, attempts, lastAnswered: now, missedAt: now, misses: misses + 1 };
  const stillOpen = missedAt !== undefined && now - missedAt < CONFIRM_AFTER;
  return { correct, attempts, lastAnswered: now, ...(stillOpen ? { missedAt, misses } : {}) };
}
export const isOpenError = (r?: QuizResult): boolean => !!r && (!r.correct || r.missedAt !== undefined);
/** When a corrected miss can be confirmed. Undefined when there is nothing to wait for. */
export const confirmAt = (r: QuizResult): number | undefined =>
  r.correct && r.missedAt !== undefined ? r.missedAt + CONFIRM_AFTER : undefined;
export const isErrorDue = (r: QuizResult | undefined, now: number): boolean =>
  isOpenError(r) && now >= (confirmAt(r!) ?? 0);
/** A failed exercise is to redo at once, like a missed question; one done with help comes back two days later. */
export const isExerciseDue = (g: ExerciseGradeResult | undefined, now: number): boolean =>
  !!g && (g.grade === 'failed' || (g.grade === 'help' && now - g.at >= 2 * DAY));

/* ---------- Level of a chapter ---------- */

/** Part of the knowledge left after some days without study. More study days = slower forgetting. */
export function retention(days: number, studyDays: number): number {
  const rate = [0.06, 0.06, 0.04, 0.025][studyDays] ?? 0.015;
  return Math.max(0.5, Math.exp(-rate * Math.max(0, days)));
}

export interface Mastery {
  level: number; // 0..100, demonstrated by answers, cards and exercises only
  started: boolean;
  /** At least one answer, card or exercise. */
  checked: boolean;
  /** Read, worked on or rated as known, but never tested. */
  toCheck: boolean;
  /** Questions and cards missed again and again. */
  recurring: number;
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

const RECENT = 5;
const EX_SCORE = { alone: 1, help: 0.6, failed: 0 } as const;
const passed = (score: number) => score >= 0.4;
/** One answer or solution; no date for solutions marked before the grades existed. */
type Result = { score: number; at?: number };
const marked = (a: Attempt): Result => ({ score: a.help ? a.score * 0.6 : a.score, at: a.at });

export function chapterMastery(ch: Chapter, e: Evidence, now: number): Mastery {
  const base = `${ch.courseId}:${ch.id}`;
  const id = (x: string) => `${base}:${x}`;
  const today = dateOf(now);
  const days = new Set<string>();
  const proofs = new Set<string>(); // days of successes: failures neither slow nor reset forgetting
  const note = (r: Result) => {
    if (r.at === undefined) return r;
    const date = dateOf(r.at);
    days.add(date);
    if (passed(r.score)) proofs.add(date);
    return r;
  };
  let recurring = 0;
  const warmup = e.activity[warmupActivityKey(base)];
  for (const [d, points] of Object.entries(e.activity[base] ?? {})) if (points + (warmup?.[d] ?? 0) >= 3) days.add(d);
  for (const [d, points] of Object.entries(warmup ?? {})) if (points >= 3) days.add(d);

  // Reading
  const read = ch.sections.filter((s) => e.readSections[id(s.id)]).length;

  // Quiz
  const quiz: Result[] = [];
  let openErrors = 0;
  for (const q of ch.quiz) {
    const r = e.quizResults[id(q.id)];
    if (!r) continue;
    if (isOpenError(r)) {
      openErrors++;
      if ((r.misses ?? 0) >= 2) recurring++;
    }
    const score = !r.correct ? 0 : r.missedAt !== undefined ? 0.5 : r.attempts === 1 ? 1 : 0.85;
    quiz.push(note({ score, at: r.lastAnswered }));
  }

  // Flashcards: each card has its own forgetting curve
  let cards = 0, seen = 0, known = 0;
  for (const c of ch.flashcards) {
    const s = e.sm2Cards[id(c.id)];
    if (!s) continue;
    seen++;
    const score = [0, 0.6, 0.85][s.reps] ?? 1;
    note({ score, at: s.lastReviewed });
    if (passed(score)) known++;
    if (s.lapses >= 2 && s.reps < 2) recurring++;
    cards += score * Math.pow(0.9, (now - s.lastReviewed) / DAY / Math.max(0.5, s.interval));
  }

  // Course exercises: one result each, the latest of the student's grade and the assistant's mark
  const attempts = e.attempts ?? {};
  const courseKeys = new Set(ch.exercises.map((x) => id(x.id)));
  const exercises: Result[] = [];
  for (const key of courseKeys) {
    const g = e.exerciseGrades[key], a = attempts[key];
    if (a && !(g && g.at > a.at)) exercises.push(note(marked(a)));
    else if (g) exercises.push(note({ score: EX_SCORE[g.grade], at: g.at }));
    else if (e.exercisesDone[key]) exercises.push({ score: 0.7 }); // solved before the grades existed
  }

  // Exercises written by the assistant: the last five count, and never stand in for a course exercise
  const mine = Object.entries(attempts).filter(([k]) => k.startsWith(`${base}:`));
  const generated = mine.filter(([k]) => !courseKeys.has(k)).map(([, a]) => note(marked(a)))
    .sort((a, b) => b.at! - a.at!).slice(0, RECENT);
  exercises.push(...generated);
  // Without course exercises, one good generated answer alone does not complete a chapter
  const exTotal = ch.exercises.length ? ch.exercises.length + generated.length : generated.length && Math.max(3, generated.length);
  const failedExercises = exercises.filter((r) => !passed(r.score)).length;

  // Sessions marked as done, and the student's own rating
  const sessionDays: string[] = [];
  for (const [d, plan] of Object.entries(e.dayPlans))
    if (plan.slots.some((s) => s.key === base && s.done)) { sessionDays.push(d); days.add(d); }
  const sessions = sessionDays.length;
  let rating: number | undefined, ratedOn = '';
  for (const d of Object.keys(e.dayFeedbacks).sort()) {
    const l = e.dayFeedbacks[d].lessons[base];
    if (l) { rating = l.score; ratedOn = d; days.add(d); }
  }

  const past = [...days].filter((d) => d <= today).sort();
  const lastStudied = past[past.length - 1];
  const proofDays = past.filter((d) => proofs.has(d));
  const fade = (date: string | undefined) => (date ? retention(daysBetween(date, today), proofDays.length) : 1);
  const keep = fade(proofDays.at(-1));
  // Each success fades from its own date
  const faded = (list: Result[]) => list.reduce((sum, r) => sum + r.score * (r.at === undefined ? keep : fade(dateOf(r.at))), 0);
  const solved = (list: Result[]) => list.filter((r) => passed(r.score)).length;

  const parts: [weight: number, total: number, score: number, succeeded: number][] = [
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

  // A self-rating can lower the level, never raise it. It weighs more when there are few results.
  let level = knowledge;
  if (rating !== undefined) {
    const w = 0.5 - 0.3 * coverage;
    level = Math.min(knowledge, (1 - w) * knowledge + w * rating * keep);
  }
  // Nothing to answer in the chapter: the check-in gives the level, and each later session adds a little.
  const own = isSelfStudy(ch) && !mine.length;
  if (own) {
    const later = sessionDays.filter((d) => d > ratedOn).length;
    level = rating === undefined ? Math.min(60, 40 * later) : Math.max(rating, Math.min(60, rating + 20 * later));
    if (lastStudied) level *= retention(daysBetween(lastStudied, today), past.length);
  }
  const answered = quiz.length, tried = exercises.length;
  const checked = answered + seen + tried > 0 || (own && rating !== undefined);

  const quizAccuracy = answered ? Math.round((100 * quiz.reduce((sum, r) => sum + r.score, 0)) / answered) : undefined;
  return {
    level: Math.round(Math.min(100, level)),
    started: checked || read + sessions > 0 || rating !== undefined,
    checked,
    toCheck: !checked && ((read > 0 && read === ch.sections.length) || sessions > 0 || (rating ?? 0) >= 50),
    recurring,
    studyDays: past.length,
    lastStudied,
    quizAccuracy,
    quizAnswered: answered,
    failedExercises,
    openErrors,
    rating,
    difficult: (answered >= 4 && quizAccuracy! < 60) || failedExercises >= 2 || recurring >= 2 || (rating !== undefined && rating < 50 && !(own && level >= 50)),
  };
}

/* ---------- Effort ---------- */

/** Minutes of work to bring a chapter from zero to the target. */
export const chapterMinutes = (ch: Chapter): number =>
  Math.round(((ch.estimatedMinutes ?? 45) * 1.5 + ch.quiz.length * 1.5 + ch.exercises.length * 8 + ch.flashcards.length) * (ch.effort ?? 1));

/**
 * Weight of a chapter at the exam. Falls back to passed weights, then TERM_CONFIG.chapterWeights, then 1.
 */
export const chapterWeight = (
  courseId: CourseId,
  chapterId: string,
  explicitWeight?: number,
  weights?: TermConfig['chapterWeights']
): number => explicitWeight ?? weights?.[courseId]?.[chapterId] ?? TERM_CONFIG.chapterWeights?.[courseId]?.[chapterId] ?? 1;

export interface MasteryLabels {
  notStarted: string;
  unchecked: string;
  weak: string;
  fragile: string;
  good: string;
  solid: string;
}

export function levelLabel(m: Pick<Mastery, 'level' | 'started' | 'checked'>, labels?: MasteryLabels): { label: string; cls: string } {
  if (!m.started) return { label: labels?.notStarted ?? 'Not started', cls: '' };
  if (!m.checked) return { label: labels?.unchecked ?? 'Not checked', cls: 'warn' };
  if (m.level < 40) return { label: labels?.weak ?? 'Weak', cls: 'bad' };
  if (m.level < 65) return { label: labels?.fragile ?? 'Fragile', cls: 'warn' };
  if (m.level < TARGET) return { label: labels?.good ?? 'Good', cls: 'accent' };
  return { label: labels?.solid ?? 'Solid', cls: 'ok' };
}
