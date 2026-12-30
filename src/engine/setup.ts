/** A course as the engine is told about it (sprint/src/types/setup.ts). */
export interface ExamSetup {
  id: string;
  code: string;
  title: string;
  date: string;
  time: string;
  minutes: number;
  oral: boolean;
  conditions: string;
  language: 'fr' | 'en' | 'nl';
  languageChosen?: boolean;
  links: string[];
  folders: string[];
}

export interface Preparing {
  running: boolean;
  doing: string;
  pausedUntil: string | null;
  pauseKnown: boolean;
  done: number;
  total: number;
  errors: { courseId: string; title: string; message: string }[];
  warnings: string[];
}

export interface AppState {
  settings: { exams: ExamSetup[]; step: string };
  prepare: Preparing;
}

export const newCourse = (language: ExamSetup['language']): ExamSetup => ({
  id: `c${Math.random().toString(36).slice(2, 9)}`,
  code: '',
  title: '',
  date: '',
  time: '09:00',
  minutes: 120,
  oral: false,
  conditions: '',
  language,
  links: [],
  folders: [],
});

export type StartScreen = 'agent' | 'courses' | 'done';

/** The setup screen for a step saved by the engine, former screens included. */
export const startScreenOf = (step: string): StartScreen =>
  step === 'done' ? 'done' : ['exams', 'sources', 'review', 'courses'].includes(step) ? 'courses' : 'agent';
