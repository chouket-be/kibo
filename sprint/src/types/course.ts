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
}

export interface ChapterSection {
  id: string;
  title: string;
  /** Markdown + LaTeX ($...$, $$...$$) + :::callout blocks */
  markdown: string;
  keyPoints?: string[];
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

export interface SourceCoverage {
  id: string;
  name: string;
  status: 'planned' | 'partial' | 'sent';
  reason?: 'budget' | 'deferred' | 'missing';
}

export interface ChapterCoverage {
  /** The source versions considered by this attempt, including those omitted by the text limit. */
  attempted: string[];
  files: SourceCoverage[];
  warnings: string[];
}

export interface Chapter {
  /** Ids of items removed or corrected on the student's request: never given again. */
  retired?: string[];
  id: string;
  courseId: CourseId;
  num: number;
  title: string;
  sources: string[];
  sourceCoverage?: ChapterCoverage;
  /** Version of the generator that wrote it; absent: before versions. */
  generator?: number;
  /** The highest section number ever given, so that an old read mark never lands on new text. */
  lastSection?: number;
  summary: string;
  estimatedMinutes?: number;
  /** 1 (straightforward) to 5 (very demanding), from the agent that wrote the chapter. */
  difficulty?: number;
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
  /** Language of the exam: everything written for this course uses it. */
  language: 'fr' | 'en' | 'nl';
  professorAdviceMarkdown: string;
  formulaSheetMarkdown?: string;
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
