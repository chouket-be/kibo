import { Chapter, CourseId, CourseMeta } from '../types/course';
import { sample101Meta } from './sample-101/meta';

/** Register your courses here, ordered chronologically by exam date. */
export const COURSES: CourseMeta[] = [sample101Meta];

export function getCourse(id: CourseId): CourseMeta {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export function getChapter(courseId: CourseId, chapterId: string): Chapter | undefined {
  return getCourse(courseId).chapters.find((ch) => ch.id === chapterId);
}

export const ALL_CHAPTERS: Chapter[] = COURSES.flatMap((c) => c.chapters);
