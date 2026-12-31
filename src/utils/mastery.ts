import { TERM_CONFIG, type TermConfig } from '../term.config';
import { Chapter, CourseId } from '../types/course';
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

export function chapterMastery(ch: Chapter, e: Evidence, now: number): Mastery {
  const base = `${ch.courseId}:${ch.id}`;
  const id = (x: string) => `${base}:${x}`;
  const today = dateOf(now);
  const days = new Set<string>();
  const proofs = new Set<string>(); // days of answers and solutions: only these slow or reset forgetting
  const prove = (ms: number) => {
    const date = dateOf(ms);
    days.add(date);
    proofs.add(date);
  };
  let recurring = 0;
  for (const [d, points] of Object.entries(e.activity[base] ?? {})) if (points >= 3) days.add(d);

  // Reading
  const read = ch.sections.filter((s) => e.readSections[id(s.id)]).length;

  // Quiz
  let quiz = 0, answered = 0, openErrors = 0;
  for (const q of ch.quiz) {
    const r = e.quizResults[id(q.id)];
    if (!r) continue;
    answered++;
    prove(r.lastAnswered);
    if (isOpenError(r)) {
      openErrors++;
      if ((r.misses ?? 0) >= 2) recurring++;
    }
    if (r.correct) quiz += r.missedAt !== undefined ? 0.5 : r.attempts === 1 ? 1 : 0.85;
  }

  // Flashcards: each card has its own forgetting curve
  let cards = 0, seen = 0;
  for (const c of ch.flashcards) {
    const s = e.sm2Cards[id(c.id)];
    if (!s) continue;
    seen++;
    prove(s.lastReviewed);
    if (s.lapses >= 2 && s.reps < 2) recurring++;
    const known = [0, 0.6, 0.85][s.reps] ?? 1;
    cards += known * Math.pow(0.9, (now - s.lastReviewed) / DAY / Math.max(0.5, s.interval));
  }

  // Exercises
  let ex = 0, tried = 0, failedExercises = 0;
  for (const x of ch.exercises) {
    const g = e.exerciseGrades[id(x.id)];
    if (g) {
      tried++;
      ex += EX_SCORE[g.grade];
      if (g.grade === 'failed') failedExercises++;
      prove(g.at);
    } else if (e.exercisesDone[id(x.id)]) {
      tried++;
      ex += 0.7; // solved before the grades existed
    }
  }

  // Exercises written and corrected by the assistant: the last five results count, with those above
  let exTotal = ch.exercises.length;
  const marked = Object.entries(e.attempts ?? {}).filter(([k]) => k.startsWith(`${base}:`)).map(([, a]) => a);
  if (marked.length) {
    for (const a of marked) prove(a.at);
    const recent = marked.sort((a, b) => b.at - a.at).slice(0, RECENT).map((a) => (a.help ? a.score * 0.6 : a.score));
    ex += recent.reduce((sum, s) => sum + s, 0);
    tried += recent.length;
    failedExercises += recent.filter((s) => s < 0.4).length;
    // One good answer alone does not complete a chapter
    exTotal = Math.max(3, tried, Math.min(RECENT, exTotal));
  }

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

  const parts: [weight: number, total: number, score: number, touched: number, forgets: boolean][] = [
    [0.3, ch.quiz.length, quiz, answered, true],
    [0.25, ch.flashcards.length, cards, seen, false],
    [0.3, exTotal, ex, tried, true],
  ];
  const past = [...days].filter((d) => d <= today).sort();
  const lastStudied = past[past.length - 1];
  const proofDays = past.filter((d) => proofs.has(d));
  const lastProof = proofDays.at(-1);
  const keep = lastProof ? retention(daysBetween(lastProof, today), proofDays.length) : 1;
  let sum = 0, knowledge = 0, coverage = 0;
  for (const [w, total, score, touched, forgets] of parts) {
    if (!total) continue;
    sum += w;
    knowledge += w * (score / total) * (forgets ? keep : 1);
    coverage += w * (touched / total);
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
  const own = isSelfStudy(ch) && !marked.length;
  if (own) {
    const later = sessionDays.filter((d) => d > ratedOn).length;
    level = rating === undefined ? Math.min(60, 40 * later) : Math.max(rating, Math.min(60, rating + 20 * later));
    if (lastStudied) level *= retention(daysBetween(lastStudied, today), past.length);
  }
  const checked = answered + seen + tried > 0 || (own && rating !== undefined);

  const quizAccuracy = answered ? Math.round((100 * quiz) / answered) : undefined;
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
