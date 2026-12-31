/**
 * What Kibo learns about the student, kept apart from the term so that it follows them from one to the next.
 * Totals per device, course and month: a device only writes its own lines, so merging never counts twice.
 */
import { useMemo, useSyncExternalStore } from 'react';

const LS_KEY = 'kibo:learner:v1';
const DEVICE_KEY = 'kibo:device';

export type EntryKind = 'quiz' | 'card' | 'exercise' | 'attempt';

export interface Entry {
  at: number;
  /** `${courseId}:${chapterId}` */
  chapter: string;
  item: string;
  kind: EntryKind;
  score: number; // 0..1
  seconds?: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  /** Never answered before. */
  first?: boolean;
  mistake?: string;
  /** An exercise solved with help. */
  help?: boolean;
}

export interface Totals {
  answers: number;
  firstTry: number;
  firstRight: number;
  timed: number;
  seconds: number;
  /** Seconds these timed answers usually take. */
  expected: number;
  mistakes: Record<string, number>;
}

export type Level = 'easy' | 'normal' | 'hard';
export type Moment = 'morning' | 'afternoon' | 'evening';
const MOMENTS: Moment[] = ['morning', 'afternoon', 'evening'];

/** How the student works, whatever the course. */
export interface Habits {
  answers: number;
  right: number;
  /** Answers and right answers by part of the day. */
  moments: Record<Moment, [number, number]>;
  /** Days with at least one answer, `YYYY-MM-DD`. */
  days: string[];
  exercises: number;
  helped: number;
  /** Given in less than a third of the usual time. */
  quick: number;
  quickRight: number;
  mistakes: Record<string, number>;
}

export interface CourseName { code: string; title: string }

export interface LearnerCard {
  version: 1;
  lines: Record<string, Totals>; // `${device}|${courseId}|${YYYY-MM}`
  habits: Record<string, Habits>; // `${device}|${YYYY-MM}`
  /** Kept here: a course of an earlier term is no longer in the catalog. */
  names: Record<string, CourseName>;
  /** Difficulty the student set for a course; none while on « auto ». */
  levels: Record<string, Level>;
}

export const EMPTY_CARD: LearnerCard = { version: 1, lines: {}, habits: {}, names: {}, levels: {} };
const HABIT_COUNTS = ['answers', 'right', 'exercises', 'helped', 'quick', 'quickRight'] as const;
const NO_HABITS = (): Habits => ({ answers: 0, right: 0, moments: { morning: [0, 0], afternoon: [0, 0], evening: [0, 0] }, days: [], exercises: 0, helped: 0, quick: 0, quickRight: 0, mistakes: {} });
/** Under this, nothing is said: chance would speak. */
export const ENOUGH = 20;
const NOTHING: Totals = { answers: 0, firstTry: 0, firstRight: 0, timed: 0, seconds: 0, expected: 0, mistakes: {} };
const COUNTS = ['answers', 'firstTry', 'firstRight', 'timed', 'seconds', 'expected'] as const;

const CAP: Record<EntryKind, number> = { quiz: 600, card: 120, exercise: 2700, attempt: 2700 };
const EXERCISE = { easy: 300, medium: 600, hard: 900 };
const usual = (e: Entry) => (e.kind === 'quiz' ? 60 : e.kind === 'card' ? 20 : EXERCISE[e.difficulty ?? 'medium']);

const two = (n: number) => String(n).padStart(2, '0');
const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

function addHabit(h: Habits, e: Entry, mistake: string | undefined): Habits {
  const date = new Date(e.at);
  const moment: Moment = date.getHours() < 12 ? 'morning' : date.getHours() < 18 ? 'afternoon' : 'evening';
  const right = e.score >= 0.75 ? 1 : 0;
  const quick = !!e.seconds && e.seconds * 3 < usual(e);
  const exercise = e.kind === 'exercise' || e.kind === 'attempt';
  const day = dayOf(date);
  return {
    answers: h.answers + 1,
    right: h.right + right,
    moments: { ...h.moments, [moment]: [h.moments[moment][0] + 1, h.moments[moment][1] + right] },
    days: h.days.includes(day) ? h.days : [...h.days, day],
    exercises: h.exercises + (exercise ? 1 : 0),
    helped: h.helped + (exercise && e.help ? 1 : 0),
    quick: h.quick + (quick ? 1 : 0),
    quickRight: h.quickRight + (quick ? right : 0),
    mistakes: mistake ? { ...h.mistakes, [mistake]: (h.mistakes[mistake] ?? 0) + 1 } : h.mistakes,
  };
}

export function addToCard(card: LearnerCard, device: string, e: Entry, name?: CourseName): LearnerCard {
  const day = dayOf(new Date(e.at));
  const month = day.slice(0, 7);
  const courseId = e.chapter.split(':')[0];
  const key = `${device}|${courseId}|${month}`;
  const habit = `${device}|${month}`;
  const line = card.lines[key] ?? NOTHING;
  const timed = !!e.seconds && e.seconds > 0;
  const mistake = e.mistake && e.mistake !== 'none' ? e.mistake : undefined;
  return {
    ...card,
    habits: { ...card.habits, [habit]: addHabit(card.habits[habit] ?? NO_HABITS(), e, mistake) },
    names: name ? { ...card.names, [courseId]: name } : card.names,
    lines: {
      ...card.lines,
      [key]: {
        answers: line.answers + 1,
        firstTry: line.firstTry + (e.first ? 1 : 0),
        firstRight: line.firstRight + (e.first && e.score >= 0.75 ? 1 : 0),
        timed: line.timed + (timed ? 1 : 0),
        seconds: line.seconds + (timed ? Math.min(e.seconds!, CAP[e.kind]) : 0),
        expected: line.expected + (timed ? usual(e) : 0),
        mistakes: mistake ? { ...line.mistakes, [mistake]: (line.mistakes[mistake] ?? 0) + 1 } : line.mistakes,
      },
    },
  };
}

/** A line only grows: of two copies of it, the one with more answers is the newer. */
export function mergeCards(a: LearnerCard, b: LearnerCard): LearnerCard {
  const lines = { ...a.lines };
  for (const [key, line] of Object.entries(b.lines)) if (!lines[key] || line.answers > lines[key].answers) lines[key] = line;
  const habits = { ...a.habits };
  for (const [key, h] of Object.entries(b.habits)) if (!habits[key] || h.answers > habits[key].answers) habits[key] = h;
  return { version: 1, lines, habits, names: { ...b.names, ...a.names }, levels: { ...b.levels, ...a.levels } };
}

export function forgetCourse(card: LearnerCard, courseId: string): LearnerCard {
  const names = { ...card.names };
  delete names[courseId];
  return { ...setLevel(card, courseId, undefined), names, lines: Object.fromEntries(Object.entries(card.lines).filter(([key]) => key.split('|')[1] !== courseId)) };
}

export function setLevel(card: LearnerCard, courseId: string, level: Level | undefined): LearnerCard {
  const levels = { ...card.levels };
  if (level) levels[courseId] = level;
  else delete levels[courseId];
  return { ...card, levels };
}

export const forgetHabits = (card: LearnerCard): LearnerCard => ({ ...card, habits: {} });

/** Real time over usual time. Undefined while too few answers were timed. */
export const paceOf = (t: Pick<Totals, 'timed' | 'seconds' | 'expected'>): number | undefined =>
  t.timed >= ENOUGH && t.expected ? t.seconds / t.expected : undefined;

export interface HabitFacts {
  answers: number;
  /** When most answers are given. */
  moment?: Moment;
  /** A part of the day clearly better than the rest, in percent of right answers. */
  best?: { moment: Moment; rate: number; other: number };
  daysPerWeek?: number;
  /** Exercises solved with help, in percent. */
  helpShare?: number;
  hasty?: boolean;
  mistake?: string;
}

const percent = (part: number, whole: number) => Math.round((100 * part) / whole);

export function habitsOf(card: LearnerCard, now: number): HabitFacts {
  const all = Object.values(card.habits);
  const sum = NO_HABITS();
  for (const h of all) {
    for (const n of HABIT_COUNTS) sum[n] += h[n];
    for (const m of MOMENTS) sum.moments[m] = [sum.moments[m][0] + h.moments[m][0], sum.moments[m][1] + h.moments[m][1]];
    for (const [m, n] of Object.entries(h.mistakes)) sum.mistakes[m] = (sum.mistakes[m] ?? 0) + n;
  }
  const facts: HabitFacts = { answers: sum.answers };
  if (sum.answers < ENOUGH) return facts;

  facts.moment = [...MOMENTS].sort((a, b) => sum.moments[b][0] - sum.moments[a][0])[0];
  const compared = MOMENTS.filter((m) => sum.moments[m][0] >= ENOUGH).flatMap((moment) => {
    const [n, right] = sum.moments[moment];
    if (sum.answers - n < ENOUGH) return [];
    return [{ moment, rate: percent(right, n), other: percent(sum.right - right, sum.answers - n) }];
  });
  const best = compared.sort((a, b) => b.rate - b.other - (a.rate - a.other))[0];
  if (best && best.rate - best.other >= 10) facts.best = best;

  // Over the last four weeks, once two weeks are known
  const days = [...new Set(all.flatMap((h) => h.days))].sort();
  const span = (now - Date.parse(`${days[0]}T12:00:00`)) / 86_400_000;
  if (span >= 14) {
    const from = dayOf(new Date(now - 28 * 86_400_000));
    facts.daysPerWeek = Math.max(1, Math.round(days.filter((d) => d > from).length / (Math.min(28, span) / 7)));
  }
  if (sum.exercises >= 5) facts.helpShare = percent(sum.helped, sum.exercises);
  if (sum.quick >= 10 && sum.quickRight / sum.quick < sum.right / sum.answers - 0.15) facts.hasty = true;
  const [mistake] = Object.entries(sum.mistakes).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (mistake) facts.mistake = mistake;
  return facts;
}

export function summaryOf(card: LearnerCard): (Totals & { courseId: string })[] {
  const courses = new Map<string, Totals & { courseId: string }>();
  for (const [key, line] of Object.entries(card.lines)) {
    const courseId = key.split('|')[1];
    const sum = courses.get(courseId) ?? { courseId, ...NOTHING, mistakes: {} };
    for (const n of COUNTS) sum[n] += line[n];
    for (const [m, n] of Object.entries(line.mistakes)) sum.mistakes[m] = (sum.mistakes[m] ?? 0) + n;
    courses.set(courseId, sum);
  }
  return [...courses.values()];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** A damaged line is dropped, a damaged card is empty. */
export function readCard(raw: unknown): LearnerCard {
  if (!isObject(raw) || raw.version !== 1 || !isObject(raw.lines)) return EMPTY_CARD;
  const countsOf = (v: unknown) => Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter((e): e is [string, number] => isCount(e[1])));
  const lines = Object.entries(raw.lines).flatMap(([key, line]): [string, Totals][] => {
    if (key.split('|').length !== 3 || !isObject(line) || !COUNTS.every((n) => isCount(line[n])) || !isObject(line.mistakes)) return [];
    return [[key, { ...(Object.fromEntries(COUNTS.map((n) => [n, line[n]])) as unknown as Totals), mistakes: countsOf(line.mistakes) }]];
  });
  const isPair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(isCount);
  const habits = Object.entries(isObject(raw.habits) ? raw.habits : {}).flatMap(([key, h]): [string, Habits][] => {
    if (key.split('|').length !== 2 || !isObject(h) || !HABIT_COUNTS.every((n) => isCount(h[n])) || !Array.isArray(h.days)) return [];
    const moments = isObject(h.moments) ? h.moments : {};
    if (!MOMENTS.every((m) => isPair(moments[m]))) return [];
    return [[key, {
      ...(Object.fromEntries(HABIT_COUNTS.map((n) => [n, h[n]])) as unknown as Habits),
      moments: Object.fromEntries(MOMENTS.map((m) => [m, moments[m]])) as Habits['moments'],
      days: h.days.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)),
      mistakes: countsOf(h.mistakes),
    }]];
  });
  const names = Object.entries(isObject(raw.names) ? raw.names : {}).flatMap(([id, n]): [string, CourseName][] =>
    isObject(n) && typeof n.code === 'string' && typeof n.title === 'string' ? [[id, { code: n.code, title: n.title }]] : []
  );
  const levels = Object.entries(isObject(raw.levels) ? raw.levels : {}).filter((e): e is [string, Level] => ['easy', 'normal', 'hard'].includes(e[1] as string));
  return { version: 1, lines: Object.fromEntries(lines), habits: Object.fromEntries(habits), names: Object.fromEntries(names), levels: Object.fromEntries(levels) };
}

export const isEmptyCard = (card: LearnerCard) => [card.lines, card.habits, card.levels].every((part) => !Object.keys(part).length);

export function loadCard(): LearnerCard {
  try {
    return readCard(JSON.parse(localStorage.getItem(LS_KEY) ?? 'null'));
  } catch {
    return EMPTY_CARD;
  }
}

export function saveCard(card: LearnerCard | null): void {
  try {
    if (card && !isEmptyCard(card)) localStorage.setItem(LS_KEY, JSON.stringify(card));
    else localStorage.removeItem(LS_KEY);
  } catch {
    // Storage full: the card misses an answer, the progress is what matters
  }
  listeners.forEach((tell) => tell());
}

const listeners = new Set<() => void>();
const watch = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
const text = () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(LS_KEY));

/** The card, read again each time it is saved. */
export function useLearnerCard(): LearnerCard {
  const saved = useSyncExternalStore(watch, text, () => null);
  return useMemo(() => loadCard(), [saved]);
}

export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** Adds the card of a backup, if it has one. The answer undoes it. */
export function restoreCard(backup: string): () => void {
  let restored = EMPTY_CARD;
  try {
    restored = readCard(JSON.parse(backup)?.learner);
  } catch {
    // not a backup: nothing to add
  }
  if (isEmptyCard(restored)) return () => {};
  const before = loadCard();
  saveCard(mergeCards(before, restored));
  return () => saveCard(before);
}
