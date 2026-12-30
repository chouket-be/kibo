import { cardKey, quizKey, type StudyPersistedState } from '../store/state';
import type { Chapter, CourseId } from '../types/course';
import type { StudyPurpose } from '../types/schedule';

export type StepId = 'summary' | 'exercises' | 'cards' | 'recall' | 'quiz' | 'oral';

export interface GuideStep {
  id: StepId;
  label: string;
  done: boolean;
  /** Exercises answered today, up to the goal. */
  count?: number;
  /** Ticked by hand: nothing records that it was done. */
  manual: boolean;
}

const ORDER: Record<StudyPurpose, StepId[]> = {
  learn: ['summary', 'exercises', 'cards', 'recall', 'quiz'],
  reinforce: ['summary', 'exercises', 'cards', 'recall', 'quiz'],
  practice: ['exercises', 'cards', 'quiz'],
  review: ['cards', 'quiz', 'exercises'],
  'oral-prep': ['cards', 'oral'],
  'exam-warmup': ['cards'],
};
const EXERCISES = 3;
const QUESTIONS = 5;

/** Where the tick of a step is stored, with the other notes. */
export const tickKey = (date: string, courseId: string, chapterId: string, step: StepId) => `step:${date}:${courseId}:${chapterId}:${step}`;

const day = (ms: number) => new Date(ms).toDateString();

/** The steps of a session on one chapter, ticked from today's results. */
export function guideSteps(
  o: { purpose: StudyPurpose; courseId: CourseId; chapter: Chapter; date: string; nowMs: number },
  state: Pick<StudyPersistedState, 'attempts' | 'sm2Cards' | 'quizResults' | 'chapterNotes'>
): GuideStep[] {
  const { courseId, chapter, nowMs } = o;
  const today = day(nowMs);
  const answered = Object.entries(state.attempts).filter(([k, a]) => k.startsWith(`${courseId}:${chapter.id}:`) && day(a.at) === today).length;
  const due = chapter.flashcards.filter((c) => {
    const s = state.sm2Cards[cardKey(courseId, chapter.id, c.id)];
    return !s || s.due <= nowMs;
  }).length;
  const quizzed = chapter.quiz.filter((q) => {
    const r = state.quizResults[quizKey(courseId, chapter.id, q.id)];
    return r && day(r.lastAnswered) === today;
  }).length;
  const questions = Math.min(QUESTIONS, chapter.quiz.length);

  return ORDER[o.purpose].map((id): GuideStep => {
    const ticked = !!state.chapterNotes[tickKey(o.date, courseId, chapter.id, id)]?.text;
    const step = (label: string, done: boolean, manual = false): GuideStep => ({ id, label, done: done || ticked, manual });
    switch (id) {
      case 'summary': return step('Résumé', false, true);
      case 'exercises': return { ...step('Exercices', answered >= EXERCISES), count: Math.min(answered, EXERCISES) };
      case 'cards': return step('Cartes', !due);
      case 'recall': return step('Expliquer', false, true);
      case 'quiz': return step('Quiz', quizzed >= questions);
      case 'oral': return step('Oral', false, true);
    }
  });
}

export interface Held { date: string; id: string }

/** The session on screen stays the one you started: a new hour never swaps it under your answer. */
export const holdSession = (held: Held | null, date: string, currentId: string | undefined): Held | null =>
  held && held.date === date ? held : currentId ? { date, id: currentId } : null;
