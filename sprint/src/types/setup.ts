import type { ChapterCoverage } from './course';

export type Lang = 'fr' | 'en' | 'nl';

/** Less, as usual or more. */
export type Level = -1 | 0 | 1;
export interface CourseStyle { density?: Level; complexity?: Level; figures?: Level; interactivity?: Level }

export interface ExamSetup {
  id: string;
  code: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  minutes: number;
  oral: boolean;
  conditions: string;
  language: Lang;
  /** Set by the student or read on the course page: the name no longer decides. */
  languageChosen?: boolean;
  links: string[];
  /** Folders followed for this course: a full path is on the computer, otherwise inside the Drive. */
  folders: string[];
  /** How the student wants this course written. Absent: as usual. */
  style?: CourseStyle;
}

/** One exam read in the student's calendar, in local time. */
export interface CalendarExam {
  title: string;
  code: string;
  date: string;
  /** Empty when the calendar only gives the day. */
  time: string;
  minutes: number | null;
  /** Set when the range is too long to be a duration: the student passes at some moment in it. */
  window: [string, string] | null;
  oral: boolean | null;
}

/** An exam of one card that the calendar no longer gives as it did. */
export interface CalendarChange { id: string; courseId: string; title: string; from: CalendarExam | null; to: CalendarExam | null }

/** What the window knows of the calendar. The link itself stays on the server. */
export interface CalendarState { following: boolean; exams: CalendarExam[]; changes: CalendarChange[]; failing: boolean }

export type WizardStep = 'welcome' | 'agent' | 'drive' | 'exams' | 'sources' | 'review' | 'courses' | 'done';

export interface Settings {
  step: WizardStep;
  exams: ExamSetup[];
  day: { start: string; end: string };
  periodStart: string;
  drive: string | null;
  /** The provider of agents the student chose. */
  agent?: string;
  /** How hard the student wants the exercises; automatic when absent. */
  difficulty?: 'easier' | 'harder';
  /** False: the course pages are not read again when the app opens. */
  webCheck?: boolean;
}

export interface SourceFile { id: string; name: string; from: 'upload' | 'drive' | 'web'; size: number; pages?: number }

export interface OutlineChapter { id: string; title: string; description: string; files: string[]; include: boolean }

export interface PrepareState {
  running: boolean;
  /** What is being done right now, in words the student reads. */
  doing: string;
  pausedUntil: string | null;
  /** False when the provider does not say when: `pausedUntil` is then only the next try. */
  pauseKnown: boolean;
  done: number;
  total: number;
  errors: { courseId: string; chapterId?: string; course?: string; title: string; message: string }[];
  /** What a chapter had to leave out. */
  warnings: string[];
  coverage?: { courseId: string; course: string; chapterId: string; title: string; coverage?: ChapterCoverage; outdated?: boolean }[];
  /** How far the file being read has got. */
  step?: { value: number; max: number } | null;
}

/** What the watch over the Drive has to tell. */
export interface WatchState {
  checking: boolean;
  /** Why new files are not studied yet. */
  waiting: 'quota' | 'error' | null;
  error?: string;
  /** Files or folders of the Drive that were not taken. */
  left: string[];
  news: { at: number; course: string; name: string; kind: 'added' | 'replaced'; where: string }[];
  google: { courseId: string; title: string; count: number; lastFetchedAt: string | null }[];
  /** The course pages looked at again without a window. */
  web?: { checking: boolean; signedOut: { courseId: string; course: string; link: string }[] };
}
