import { TERM_CONFIG } from '../term.config';
import type { CourseId } from '../types/course';
import type { DayFeedback, DayMode, DayPlan, Pins } from '../types/schedule';

export type ThemeMode = 'light' | 'sepia' | 'dark' | 'system';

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
}

export type ExerciseGrade = 'alone' | 'help' | 'failed';
export interface ExerciseGradeResult {
  grade: ExerciseGrade;
  at: number;
}

/** One marked answer, on a built-in or an AI exercise. */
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
  label: string;
  timestamp: number;
}

export interface StudyPersistedState {
  version: 1;
  updatedAt: number;
  /** Time of the last fresh start: a copy older than it is dropped, not merged. */
  resetAt?: number;
  readSections: Record<string, boolean>; // `${courseId}:${chapterId}:${sectionId}`
  quizResults: Record<string, QuizResult>; // `${courseId}:${chapterId}:${questionId}`
  exercisesDone: Record<string, boolean>; // `${courseId}:${chapterId}:${exerciseId}`
  sm2Cards: Record<string, Sm2State>; // `${courseId}:${chapterId}:${cardId}`
  dayFeedbacks: Record<string, DayFeedback>; // `YYYY-MM-DD`
  dayModes: Record<string, DayMode>; // `YYYY-MM-DD`
  exerciseGrades: Record<string, ExerciseGradeResult>; // same keys as exercisesDone
  activity: Record<string, Record<string, number>>; // `${courseId}:${chapterId}` -> date -> points
  attempts: Record<string, Attempt>; // `${courseId}:${chapterId}:${attemptId}`
  dayPlans: Record<string, DayPlan>; // `YYYY-MM-DD`
  pins: Pins;
  highlights: Record<string, Highlight>; // `${courseId}:${chapterId}:${id}`
  chapterNotes: Record<string, { text: string; at: number }>; // `${courseId}:${chapterId}`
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
  version: 1,
  updatedAt: 0,
  resetAt: 0,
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
  stamps: {},
  reading: { size: 100, width: 'normal', spacing: 'normal', stepped: true },
  lastVisited: null,
  theme: 'system',
  focusMode: false,
  readingFont: 'sans',
};

const KNOWN_KEYS = new Set<string>(Object.keys(DEFAULT_STATE));

export const sectionKey = (courseId: CourseId, chapterId: string, sectionId: string) =>
  `${courseId}:${chapterId}:${sectionId}`;
export const quizKey = (courseId: CourseId, chapterId: string, qId: string) =>
  `${courseId}:${chapterId}:${qId}`;
export const exerciseKey = (courseId: CourseId, chapterId: string, exId: string) =>
  `${courseId}:${chapterId}:${exId}`;
export const cardKey = (courseId: CourseId, chapterId: string, cId: string) =>
  `${courseId}:${chapterId}:${cId}`;

/** Backfills fields missing from older saves and drops unknown keys. */
export function withDefaults(saved: Partial<StudyPersistedState>): StudyPersistedState {
  const out = { ...DEFAULT_STATE } as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(saved)) {
    if (!KNOWN_KEYS.has(k)) continue;
    if (v !== undefined && (v !== null || k === 'lastVisited')) out[k] = v;
  }
  return out as unknown as StudyPersistedState;
}

export function loadState(): StudyPersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StudyPersistedState>;
    return withDefaults(parsed);
  } catch {
    return DEFAULT_STATE;
  }
}

export function saveState(state: StudyPersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}
