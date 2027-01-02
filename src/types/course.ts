export type CourseId = string;

export type ChapterTab = 'study' | 'flashcards' | 'quiz' | 'exercises' | 'sims' | 'labs' | 'glossary' | 'notes';

export interface ExamInfo {
  /** ISO timestamp with timezone offset, e.g. '2027-01-08T15:00:00+01:00' */
  dateIso: string;
  dateLabel: string;
  timeLabel: string;
  durationLabel: string;
  format: 'Written' | 'Oral';
  room: string;
  conditions: string;
  weightSummary: string;
  /** Optional explicit schedule slot overrides for exam day generation. */
  examDay?: {
    timeStart: string;
    timeEnd: string;
    formatSummary?: string;
  };
}

export interface PlannedChapter {
  id: string;
  num: number;
  title: string;
  sourceLabel: string;
  description: string;
  /** Added by the student without content: planned right away, studied from their own notes. */
  selfStudy?: boolean;
}

export interface ChapterSection {
  id: string;
  title: string;
  /** Markdown + LaTeX ($...$, $$...$$) + :::def|theorem|algo|example|intuition|warn|exam|code|note|tip blocks */
  markdown: string;
  /** The title is a `## ` line of the lesson the student typed, written again when they edit it. */
  heading?: true;
  keyPoints?: string[];
  /** Quiz questions of this section, in order. Omit to match automatically; [] shows none. */
  questionIds?: string[];
  /** Entries of the chapter's `simulatorIds`, in order. */
  simulatorIds?: string[];
  /** Exercises of the chapter, in order. */
  exerciseIds?: string[];
}

export interface GlossaryItem {
  id: string;
  term: string;
  def: string;
}

export interface Flashcard {
  id: string;
  q: string;
  a: string;
  tag?: string;
}

export type QuizQuestion =
  | {
      id: string;
      type: 'mcq';
      q: string;
      options: string[];
      /** Single index or array of indices for multi-select */
      answer: number | number[];
      explain: string;
    }
  | {
      id: string;
      type: 'tf';
      q: string;
      answer: boolean;
      explain: string;
    }
  | {
      id: string;
      type: 'short';
      q: string;
      answer: string;
      explain: string;
    };

export interface Exercise {
  id: string;
  title: string;
  source: string;
  difficulty: 'easy' | 'medium' | 'hard';
  statement: string;
  hints: string[];
  solution: string;
}

export interface Chapter {
  id: string;
  courseId: CourseId;
  num: number;
  title: string;
  sources: string[];
  summary: string;
  estimatedMinutes?: number;
  /** 1 (straightforward) to 5 (very demanding), from the agent that wrote the chapter. */
  difficulty?: number;
  /** Typed by the student in Tiwi, who may edit it there. */
  handWritten?: boolean;
  /** Computed for this student, never stored: what the chapter's minutes are multiplied by. */
  effort?: number;
  /** Optional relative exam weight used by the adaptive planner (default 1.0). */
  weight?: number;
  sections: ChapterSection[];
  glossary: GlossaryItem[];
  flashcards: Flashcard[];
  quiz: QuizQuestion[];
  exercises: Exercise[];
  simulatorIds?: string[];
}

export interface CourseMeta {
  id: CourseId;
  code: string;
  title: string;
  shortTitle: string;
  professor: string;
  colorVar: string;
  softColorVar: string;
  exam: ExamInfo;
  professorAdviceMarkdown: string;
  formulaSheetMarkdown?: string;
  /** Only what the student typed into a course of the desktop engine: shown over it, under the same id. */
  ofEngine?: boolean;
  plannedChapters: PlannedChapter[];
  chapters: Chapter[];
}

export interface SimulatorDefinition {
  id: string;
  title: string;
  description: string;
  courseId: CourseId;
  /** Chapters whose Simulators tab shows it. */
  chapters?: string[];
  render: () => React.ReactNode;
}
