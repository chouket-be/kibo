/**
 * What Kibo learns about the student, kept apart from the term so that it follows them from one to the next.
 * Totals per device, course and month: a device only writes its own lines, so merging never counts twice.
 */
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

export interface LearnerCard {
  version: 1;
  lines: Record<string, Totals>; // `${device}|${courseId}|${YYYY-MM}`
}

export const EMPTY_CARD: LearnerCard = { version: 1, lines: {} };
const NOTHING: Totals = { answers: 0, firstTry: 0, firstRight: 0, timed: 0, seconds: 0, expected: 0, mistakes: {} };
const COUNTS = ['answers', 'firstTry', 'firstRight', 'timed', 'seconds', 'expected'] as const;

const CAP: Record<EntryKind, number> = { quiz: 600, card: 120, exercise: 2700, attempt: 2700 };
const EXERCISE = { easy: 300, medium: 600, hard: 900 };
const usual = (e: Entry) => (e.kind === 'quiz' ? 60 : e.kind === 'card' ? 20 : EXERCISE[e.difficulty ?? 'medium']);

export function addToCard(card: LearnerCard, device: string, e: Entry): LearnerCard {
  const date = new Date(e.at);
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  const key = `${device}|${e.chapter.split(':')[0]}|${month}`;
  const line = card.lines[key] ?? NOTHING;
  const timed = !!e.seconds && e.seconds > 0;
  const mistake = e.mistake && e.mistake !== 'none' ? e.mistake : undefined;
  return {
    version: 1,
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
  return { version: 1, lines };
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
  const lines = Object.entries(raw.lines).flatMap(([key, line]): [string, Totals][] => {
    if (key.split('|').length !== 3 || !isObject(line) || !COUNTS.every((n) => isCount(line[n])) || !isObject(line.mistakes)) return [];
    const mistakes = Object.fromEntries(Object.entries(line.mistakes).filter((e): e is [string, number] => isCount(e[1])));
    return [[key, { ...(Object.fromEntries(COUNTS.map((n) => [n, line[n]])) as unknown as Totals), mistakes }]];
  });
  return { version: 1, lines: Object.fromEntries(lines) };
}

export function loadCard(): LearnerCard {
  try {
    return readCard(JSON.parse(localStorage.getItem(LS_KEY) ?? 'null'));
  } catch {
    return EMPTY_CARD;
  }
}

export function saveCard(card: LearnerCard | null): void {
  try {
    if (card && Object.keys(card.lines).length) localStorage.setItem(LS_KEY, JSON.stringify(card));
    else localStorage.removeItem(LS_KEY);
  } catch {
    // Storage full: the card misses an answer, the progress is what matters
  }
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
  if (!Object.keys(restored.lines).length) return () => {};
  const before = loadCard();
  saveCard(mergeCards(before, restored));
  return () => saveCard(before);
}
