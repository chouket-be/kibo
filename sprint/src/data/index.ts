import type { Chapter, CourseId, CourseMeta } from '../types/course';

/** Filled once the student's courses are read, before anything that uses them is imported. */
export const COURSES: CourseMeta[] = [];
export const ALL_CHAPTERS: Chapter[] = [];

export function setCourses(list: CourseMeta[]): void {
  COURSES.splice(0, COURSES.length, ...[...list].sort((a, b) => a.exam.dateIso.localeCompare(b.exam.dateIso)));
  ALL_CHAPTERS.splice(0, ALL_CHAPTERS.length, ...COURSES.flatMap((c) => c.chapters));
}

export function getCourse(id: CourseId): CourseMeta {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export function getChapter(courseId: CourseId, chapterId: string): Chapter | undefined {
  return getCourse(courseId)?.chapters.find((ch) => ch.id === chapterId);
}
