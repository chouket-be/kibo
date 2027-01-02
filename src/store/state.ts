import { isNewer, migrate, MIGRATIONS, SAVE_VERSION, versionOf } from './migrations';
import { writeText } from './storageText';
import { TERM_CONFIG } from '../term.config';
import type { CourseId } from '../types/course';
import type { DayFeedback, DayMode, DayPlan, Pins } from '../types/schedule';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ReadingSettings {
  size: number; // percent
  width: 'narrow' | 'normal' | 'wide';
  spacing: 'compact' | 'normal' | 'airy';
  /** One section on the screen at a time */
  stepped: boolean;
}

/** A passage marked by the student. `start` and `end` count the characters of the text of the section. */
export interface Highlight {
  sectionId: string;
  start: number;
  end: number;
  quote: string;
  note: string;
  at: number;
}

export type ReadingFont = 'sans' | 'serif';
export type Sm2Rating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'local';

export interface Sm2State {
  interval: number; // days
  ease: number;
  reps: number;
  lapses: number;
  due: number; // epoch ms
  lastReviewed: number;
}

export interface QuizResult {
  correct: boolean;
  attempts: number;
  lastAnswered: number;
  /** Last miss, kept until the question is answered correctly on another day. */
  missedAt?: number;
  /** Incorrect answers since the last confirmed correction, not total attempts. */
  misses?: number;
}

export type ExerciseGrade = 'alone' | 'help' | 'failed';
export interface ExerciseGradeResult {
  grade: ExerciseGrade;
  at: number;
}

/** One marked answer to an exercise written by the assistant. */
export interface Attempt {
  score: number; // 0..1
  help: boolean;
  mistake: string;
  at: number;
}

export interface LastVisited {
  courseId: CourseId;
  chapterId: string;
  tab: string;
  section?: string;
  label: string;
  timestamp: number;
}

export interface StudyPersistedState {
  version: number;
  updatedAt: number;
  readSections: Record<string, boolean>; // `${courseId}:${chapterId}:${sectionId}`
  quizResults: Record<string, QuizResult>; // `${courseId}:${chapterId}:${questionId}`
  exercisesDone: Record<string, boolean>; // `${courseId}:${chapterId}:${exerciseId}`
  sm2Cards: Record<string, Sm2State>; // `${courseId}:${chapterId}:${cardId}`
  dayFeedbacks: Record<string, DayFeedback>; // `YYYY-MM-DD`
  dayModes: Record<string, DayMode>; // `YYYY-MM-DD`
  exerciseGrades: Record<string, ExerciseGradeResult>; // same keys as exercisesDone
  activity: Record<string, Record<string, number>>; // chapter key (with ":exam-warmup" for warm-ups) -> date -> points
  attempts: Record<string, Attempt>; // `${courseId}:${chapterId}:${attemptId}`
  dayPlans: Record<string, DayPlan>; // `YYYY-MM-DD`
  pins: Pins;
  highlights: Record<string, Highlight>; // `${courseId}:${chapterId}:${id}`
  chapterNotes: Record<string, { text: string; at: number }>; // `${courseId}:${chapterId}`
  /** Set aside as not useful, `${courseId}:${chapterId}:${itemId}:${kind}` */
  hidden: Record<string, boolean>;
  /** Time of the changes that have no time of their own, to merge two devices: `${field}|${key}` */
  stamps: Record<string, number>;
  reading: ReadingSettings;
  lastVisited: LastVisited | null;
  theme: ThemeMode;
  focusMode: boolean;
  readingFont: ReadingFont;
}

export const STORAGE_KEY = TERM_CONFIG.storageKey;

export const DEFAULT_STATE: StudyPersistedState = {
  version: SAVE_VERSION,
  updatedAt: 0,
  readSections: {},
  quizResults: {},
  exercisesDone: {},
  sm2Cards: {},
  dayFeedbacks: {},
  dayModes: {},
  exerciseGrades: {},
  activity: {},
  attempts: {},
  dayPlans: {},
  pins: {},
  highlights: {},
  chapterNotes: {},
  hidden: {},
  stamps: {},
  reading: { size: 100, width: 'normal', spacing: 'normal', stepped: true },
  lastVisited: null,
  theme: 'system',
  focusMode: false,
  readingFont: 'sans',
};

const MAP_FIELDS = [
  'readSections',
  'quizResults',
  'exercisesDone',
  'sm2Cards',
  'dayFeedbacks',
  'dayModes',
  'exerciseGrades',
  'activity',
  'attempts',
  'dayPlans',
  'pins',
  'highlights',
  'chapterNotes',
  'hidden',
  'stamps',
] as const;

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_THEMES = new Set<ThemeMode>(['light', 'dark', 'system']);
const VALID_WIDTHS = new Set<ReadingSettings['width']>(['narrow', 'normal', 'wide']);
const VALID_SPACINGS = new Set<ReadingSettings['spacing']>(['compact', 'normal', 'airy']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
type Check = (v: unknown) => boolean;
const recordOf = (check: Check): Check => (v) =>
  isPlainObject(v) && Object.keys(v).every((key) => !UNSAFE_KEYS.has(key) && check(v[key]));
const fields = (required: Record<string, Check>, optional: Record<string, Check> = {}): Check => {
  const requiredFields = Object.entries(required);
  const optionalFields = Object.entries(optional);
  return (v) => isPlainObject(v) && requiredFields.every(([key, check]) => check(v[key])) &&
    optionalFields.every(([key, check]) => !(key in v) || check(v[key]));
};
const listOf = (check: Check): Check => (v) => Array.isArray(v) && v.every(check);
const oneOf = (...values: string[]): Check => (v) => isString(v) && values.includes(v);

const BACKUP_MAP_VALUES: Record<(typeof MAP_FIELDS)[number], Check> = {
  readSections: isBoolean,
  quizResults: fields({ correct: isBoolean, attempts: isNumber, lastAnswered: isNumber }, { missedAt: isNumber, misses: isNumber }),
  exercisesDone: isBoolean,
  sm2Cards: fields({ interval: isNumber, ease: isNumber, reps: isNumber, lapses: isNumber, due: isNumber, lastReviewed: isNumber }),
  dayFeedbacks: fields({
    date: isString,
    dayFeeling: isNumber,
    lessons: recordOf(fields({ key: isString, courseId: isString, chapterId: isString, chapterTitle: isString, score: isNumber })),
    note: isString,
    savedAt: isNumber,
  }, { excluded: listOf(isString) }),
  dayModes: oneOf('normal', 'light', 'rest'),
  exerciseGrades: fields({ grade: oneOf('alone', 'help', 'failed'), at: isNumber }),
  activity: recordOf(isNumber),
  attempts: fields({ score: isNumber, help: isBoolean, mistake: isString, at: isNumber }),
  dayPlans: fields({
    frozen: isBoolean,
    slots: listOf(fields({ slot: isNumber, key: isString, purpose: oneOf('learn', 'practice', 'reinforce', 'review', 'oral-prep', 'exam-warmup') }, {
      start: isString, end: isString, reason: isString, reasonLang: oneOf('en', 'fr'), done: isBoolean, pinned: isBoolean,
    })),
  }),
  pins: recordOf(isString),
  highlights: fields({ sectionId: isString, start: isNumber, end: isNumber, quote: isString, note: isString, at: isNumber }),
  chapterNotes: fields({ text: isString, at: isNumber }),
  hidden: isBoolean,
  stamps: isNumber,
};

const isLastVisited = fields({
  courseId: isString, chapterId: isString, tab: isString, label: isString, timestamp: isNumber,
}, { section: isString });

const BACKUP_FIELDS: Record<string, Check> = {
  ...Object.fromEntries(MAP_FIELDS.map((key) => [key, recordOf(BACKUP_MAP_VALUES[key])])),
  theme: (v) => VALID_THEMES.has(v as ThemeMode) || v === 'sepia' || v === 'nordic',
  focusMode: isBoolean,
  readingFont: oneOf('sans', 'serif'),
  lastVisited: (v) => v === null || isLastVisited(v),
  reading: fields({}, {
    size: (v) => isNumber(v) && v >= 50 && v <= 200,
    width: (v) => VALID_WIDTHS.has(v as ReadingSettings['width']),
    spacing: (v) => VALID_SPACINGS.has(v as ReadingSettings['spacing']),
    stepped: isBoolean,
  }),
};

/** Defaulting old saves is useful, but a backup must contain recognizable, correctly shaped progress. */
export function hasBackupProgress(raw: Record<string, unknown>): boolean {
  if ('updatedAt' in raw && !isNumber(raw.updatedAt)) return false;
  let found = false;
  for (const key of Object.keys(BACKUP_FIELDS)) {
    if (!(key in raw)) continue;
    if (!BACKUP_FIELDS[key](raw[key])) return false;
    found = true;
  }
  return found;
}

function sanitizeRecord(value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) return {};
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (!UNSAFE_KEYS.has(key)) clean[key] = value[key];
  }
  return clean;
}

export const sectionKey = (courseId: CourseId, chapterId: string, sectionId: string) =>
  `${courseId}:${chapterId}:${sectionId}`;
export const quizKey = (courseId: CourseId, chapterId: string, qId: string) =>
  `${courseId}:${chapterId}:${qId}`;
export const exerciseKey = (courseId: CourseId, chapterId: string, exId: string) =>
  `${courseId}:${chapterId}:${exId}`;
export const cardKey = (courseId: CourseId, chapterId: string, cId: string) =>
  `${courseId}:${chapterId}:${cId}`;

/** Backfills fields missing from older saves, drops unknown/unsafe keys, and checks value shapes. */
export function withDefaults(saved: Partial<StudyPersistedState>): StudyPersistedState {
  if (!isPlainObject(saved)) return DEFAULT_STATE;
  const raw = migrate(saved as Record<string, unknown>);
  const out: StudyPersistedState = {
    ...DEFAULT_STATE,
    version: MIGRATIONS.length + 1,
    reading: { ...DEFAULT_STATE.reading },
  };

  for (const field of MAP_FIELDS) {
    if (field in raw) {
      (out as unknown as Record<string, unknown>)[field] = sanitizeRecord(raw[field]);
    }
  }

  if (typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)) {
    out.updatedAt = raw.updatedAt;
  }
  if (typeof raw.theme === 'string') {
    if (VALID_THEMES.has(raw.theme as ThemeMode)) {
      out.theme = raw.theme as ThemeMode;
    } else if (raw.theme === 'sepia') {
      out.theme = 'light';
    } else if (raw.theme === 'nordic') {
      out.theme = 'dark';
    }
  }
  if (raw.readingFont === 'sans' || raw.readingFont === 'serif') {
    out.readingFont = raw.readingFont;
  }
  if (typeof raw.focusMode === 'boolean') {
    out.focusMode = raw.focusMode;
  }
  if (raw.lastVisited === null) {
    out.lastVisited = null;
  } else if (isPlainObject(raw.lastVisited)) {
    out.lastVisited = sanitizeRecord(raw.lastVisited) as unknown as LastVisited;
  }
  if (isPlainObject(raw.reading)) {
    const r = raw.reading;
    if (typeof r.size === 'number' && Number.isFinite(r.size) && r.size >= 50 && r.size <= 200) {
      out.reading.size = r.size;
    }
    if (typeof r.width === 'string' && VALID_WIDTHS.has(r.width as ReadingSettings['width'])) {
      out.reading.width = r.width as ReadingSettings['width'];
    }
    if (typeof r.spacing === 'string' && VALID_SPACINGS.has(r.spacing as ReadingSettings['spacing'])) {
      out.reading.spacing = r.spacing as ReadingSettings['spacing'];
    }
    if (typeof r.stepped === 'boolean') {
      out.reading.stepped = r.stepped;
    }
  }

  return out;
}

/** Keeps the text of an older save before anything converted replaces it. */
function keepBeforeConversion(storageKey: string, raw: string, saved: unknown): void {
  const from = versionOf(saved);
  const aside = `${storageKey}:before-v${from}`;
  if (from <= MIGRATIONS.length && !localStorage.getItem(aside)) writeText(localStorage, aside, raw);
}

export function loadState(storageKey: string = STORAGE_KEY): StudyPersistedState {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StudyPersistedState>;
    try {
      keepBeforeConversion(storageKey, raw, parsed);
    } catch {
      // No room: the progress is shown, `mayReplace` keeps refusing to write without the copy
    }
    return withDefaults(parsed);
  } catch {
    return DEFAULT_STATE;
  }
}

/** True when the save kept under this key was written by a later Tiwi. */
export function storedIsNewer(storageKey: string): boolean {
  try {
    const raw = localStorage.getItem(storageKey);
    return !!raw && isNewer(JSON.parse(raw));
  } catch {
    return false;
  }
}

/** An older save whose copy could not be made: nothing is written over it, and the student is told. */
export function copyMissing(storageKey: string): boolean {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return false;
    const from = versionOf(JSON.parse(raw));
    return from <= MIGRATIONS.length && !localStorage.getItem(`${storageKey}:before-v${from}`);
  } catch {
    return false;
  }
}

/** A backup must not restore courses or profile when its progress would then be refused. */
export const restoreRefused = (saveIsNewer: boolean, otherKey: string | undefined): boolean =>
  saveIsNewer || (!!otherKey && storedIsNewer(otherKey));

/** A newer save is exported as stored: what is on screen does not hold it. */
export const exportText = (storageKey: string, fallback: () => string): string =>
  (storedIsNewer(storageKey) && localStorage.getItem(storageKey)) || fallback();

/** False when the stored save must stay as it is: from a newer Tiwi, or older and impossible to convert. */
function mayReplace(storageKey: string, raw: string | null): boolean {
  if (!raw) return true;
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return true;
  }
  if (!isPlainObject(saved) || versionOf(saved) === MIGRATIONS.length + 1) return true;
  if (isNewer(saved)) return false;
  try {
    migrate(saved);
  } catch {
    return false;
  }
  keepBeforeConversion(storageKey, raw, saved);
  return true;
}

/** Returns the verified text, or false if storage refused or another tab changed it. */
export function saveState(state: StudyPersistedState, storageKey: string = STORAGE_KEY, expected?: string | null): string | false {
  try {
    const raw = localStorage.getItem(storageKey);
    const text = JSON.stringify(state);
    if (raw === text) return text;
    if ((expected !== undefined && raw !== expected) || !mayReplace(storageKey, raw)) return false;
    writeText(localStorage, storageKey, text);
    return text;
  } catch {
    return false;
  }
}
