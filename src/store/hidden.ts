/**
 * « Not useful » on a card, a quiz question or an exercise: it leaves every screen, the course itself keeps it.
 */
import type { Chapter, CourseId, CourseMeta } from '../types/course';

export type ItemKind = 'card' | 'quiz' | 'exercise';

export const hiddenKey = (courseId: CourseId, chapterId: string, id: string, kind: ItemKind) => `${courseId}:${chapterId}:${id}:${kind}`;

export const hiddenIn = (hidden: Record<string, boolean>, courseId: CourseId, chapterId: string) =>
  Object.keys(hidden).filter((key) => key.startsWith(`${courseId}:${chapterId}:`));

/** The courses as the screens show them. What has nothing hidden stays the same object. */
export function withoutHidden(courses: CourseMeta[], hidden: Record<string, boolean>): CourseMeta[] {
  if (!Object.keys(hidden).length) return courses;
  return courses.map((course) => {
    let changed = false;
    const chapters = course.chapters.map((chapter): Chapter => {
      if (!hiddenIn(hidden, course.id, chapter.id).length) return chapter;
      changed = true;
      const kept = <T extends { id: string }>(items: T[], kind: ItemKind) => items.filter((x) => !hidden[hiddenKey(course.id, chapter.id, x.id, kind)]);
      return { ...chapter, flashcards: kept(chapter.flashcards, 'card'), quiz: kept(chapter.quiz, 'quiz'), exercises: kept(chapter.exercises, 'exercise') };
    });
    return changed ? { ...course, chapters } : course;
  });
}
