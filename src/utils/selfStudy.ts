import type { Chapter, CourseMeta } from '../types/course';

/** Time for a chapter the student studies from their own notes: about two sessions. */
const SELF_STUDY_MINUTES = 90;

/** With nothing to answer, and nothing to read but their own text, only the student can tell the level. */
export const isSelfStudy = (ch: Chapter): boolean =>
  (!ch.sections.length || !!ch.handWritten) && !ch.quiz.length && !ch.flashcards.length && !ch.exercises.length;

/**
 * Chapters the planner can schedule: the written ones, and those the student added without content.
 * Chapters still queued for an agent are left out. Once written, a chapter keeps its id and its history.
 */
export function studyChapters(course: CourseMeta): Chapter[] {
  const written = new Set(course.chapters.map((ch) => ch.id));
  const own = course.plannedChapters.filter((p) => p.selfStudy && !written.has(p.id));
  if (!own.length) return course.chapters;
  return [
    ...course.chapters,
    ...own.map((p): Chapter => ({
      id: p.id, courseId: course.id, num: p.num, title: p.title, sources: [], summary: p.description,
      estimatedMinutes: SELF_STUDY_MINUTES, sections: [], glossary: [], flashcards: [], quiz: [], exercises: [],
    })),
  ].sort((a, b) => a.num - b.num);
}
