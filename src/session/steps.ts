import { cardKey, exerciseKey, quizKey, sectionKey, type StudyPersistedState } from '../store/state';
import type { Chapter, ChapterTab } from '../types/course';
import type { StudyPurpose } from '../types/schedule';

export type StepId = 'summary' | 'exercises' | 'cards' | 'recall' | 'quiz' | 'oral';

export interface SessionStep {
  id: StepId;
  /** The tab of the chapter where it is done. */
  tab: ChapterTab;
  done: boolean;
}

const ORDER: Record<StudyPurpose, StepId[]> = {
  learn: ['summary', 'exercises', 'cards', 'recall', 'quiz'],
  reinforce: ['summary', 'exercises', 'cards', 'recall', 'quiz'],
  practice: ['exercises', 'cards', 'quiz'],
  review: ['cards', 'quiz', 'exercises'],
  'oral-prep': ['cards', 'oral'],
  'exam-warmup': ['cards'],
};
const TAB: Record<StepId, ChapterTab> = { summary: 'study', exercises: 'exercises', cards: 'flashcards', quiz: 'quiz', recall: 'study', oral: 'study' };
const EXERCISES = 3;
const QUESTIONS = 5;

const day = (ms: number) => new Date(ms).toDateString();

/** The steps of a session on one chapter: what there is to do, ticked from the results of the day. */
export function sessionSteps(
  chapter: Chapter,
  purpose: StudyPurpose,
  state: StudyPersistedState,
  now: number,
  assistant: boolean,
  passed: StepId[] = []
): SessionStep[] {
  const key = [chapter.courseId, chapter.id] as const;
  const today = day(now);
  const enough = (count: number, goal: number, total: number) => count >= Math.min(goal, total);
  const done: Record<StepId, () => boolean> = {
    summary: () => chapter.sections.every((s) => state.readSections[sectionKey(...key, s.id)]) && chapter.sections.length > 0,
    exercises: () => {
      const graded = chapter.exercises.filter((x) => day(state.exerciseGrades[exerciseKey(...key, x.id)]?.at ?? 0) === today).length;
      const marked = Object.entries(state.attempts).filter(([k, a]) => k.startsWith(`${chapter.courseId}:${chapter.id}:`) && day(a.at) === today).length;
      // The assistant writes as many as needed
      return enough(graded + marked, EXERCISES, assistant ? EXERCISES : chapter.exercises.length);
    },
    cards: () => chapter.flashcards.every((c) => (state.sm2Cards[cardKey(...key, c.id)]?.due ?? 0) > now),
    quiz: () =>
      enough(chapter.quiz.filter((q) => day(state.quizResults[quizKey(...key, q.id)]?.lastAnswered ?? 0) === today).length, QUESTIONS, chapter.quiz.length),
    recall: () => false,
    oral: () => false,
  };
  const has: Record<StepId, boolean> = {
    summary: true,
    exercises: assistant || chapter.exercises.length > 0,
    cards: chapter.flashcards.length > 0,
    quiz: chapter.quiz.length > 0,
    recall: assistant,
    oral: assistant,
  };
  const ids = ORDER[purpose].filter((id) => has[id]);
  return (ids.length ? ids : (['summary'] as StepId[])).map((id) => ({ id, tab: TAB[id], done: passed.includes(id) || done[id]() }));
}

/** The next step still to do after `current`. */
export function stepAfter(steps: SessionStep[], current: StepId): SessionStep | undefined {
  return steps.slice(steps.findIndex((s) => s.id === current) + 1).find((s) => !s.done);
}
