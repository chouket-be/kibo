import { useCallback, useMemo, type ReactNode } from 'react';
import type { CourseId } from '../types/course';
import { CourseContext, useCourseCatalog } from './courseStore';
import { withoutHidden } from './hidden';
import { useStudyStore } from './useStudyStore';

/** The catalog every screen reads, without what the student set aside. `ownCourses`, saved and exported, keeps all. */
export function VisibleCatalog({ children }: { children: ReactNode }) {
  const catalog = useCourseCatalog();
  const { state } = useStudyStore();
  const courses = useMemo(() => withoutHidden(catalog.courses, state.hidden), [catalog.courses, state.hidden]);
  const allChapters = useMemo(() => courses.flatMap((c) => c.chapters), [courses]);
  const getCourse = useCallback((id: CourseId) => courses.find((c) => c.id === id) ?? courses[0], [courses]);
  const getChapter = useCallback((courseId: CourseId, chapterId: string) => getCourse(courseId)?.chapters.find((ch) => ch.id === chapterId), [getCourse]);
  const value = useMemo(() => ({ ...catalog, courses, allChapters, getCourse, getChapter }), [catalog, courses, allChapters, getCourse, getChapter]);
  return <CourseContext.Provider value={value}>{children}</CourseContext.Provider>;
}
