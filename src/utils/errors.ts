import { ALL_CHAPTERS } from '../data';
import { exerciseKey, quizKey, type StudyPersistedState } from '../store/useStudyStore';
import type { Chapter, CourseId, Exercise, QuizQuestion } from '../types/course';
import { confirmAt, isErrorDue, isExerciseDue, isOpenError } from './mastery';

export interface Errors {
  questions: { key: string; chapter: Chapter; question: QuizQuestion; at: number }[];
  exercises: { key: string; chapter: Chapter; exercise: Exercise; failed: boolean }[];
  /** Answered correctly, to confirm later. */
  waiting: number;
  /** When the first of those waiting can be confirmed. */
  nextAt?: number;
}

export function collectErrors(
  state: StudyPersistedState,
  now: number,
  course?: CourseId | 'all',
  chapters: Chapter[] = ALL_CHAPTERS
): Errors {
  const out: Errors = { questions: [], exercises: [], waiting: 0 };
  for (const chapter of chapters) {
    if (course && course !== 'all' && chapter.courseId !== course) continue;
    for (const question of chapter.quiz) {
      const key = quizKey(chapter.courseId, chapter.id, question.id), r = state.quizResults[key];
      if (isErrorDue(r, now)) out.questions.push({ key, chapter, question, at: r.lastAnswered });
      else if (isOpenError(r)) {
        out.waiting++;
        const at = confirmAt(r)!;
        out.nextAt = Math.min(out.nextAt ?? at, at);
      }
    }
    for (const exercise of chapter.exercises) {
      const key = exerciseKey(chapter.courseId, chapter.id, exercise.id), g = state.exerciseGrades[key];
      if (isExerciseDue(g, now)) out.exercises.push({ key, chapter, exercise, failed: g.grade === 'failed' });
    }
  }
  out.questions.sort((a, b) => a.at - b.at);
  out.exercises.sort((a, b) => Number(b.failed) - Number(a.failed));
  return out;
}
