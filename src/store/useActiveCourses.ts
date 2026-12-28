import { useEffect, useMemo, useState } from 'react';
import { activeCourses } from '../utils/examStatus';
import { useCourseCatalog } from './courseStore';

/** The courses whose exam is still ahead or undated, and their chapters: what global counts are made of. */
export function useActiveCourses() {
  const { courses } = useCourseCatalog();
  // A page left open during an exam moves the course aside everywhere at once when it ends.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const ids = JSON.stringify(activeCourses(courses, new Date()).map((c) => c.id));
  return useMemo(() => {
    const keep = new Set<string>(JSON.parse(ids));
    const active = courses.filter((c) => keep.has(c.id));
    return { active, past: courses.filter((c) => !keep.has(c.id)), chapters: active.flatMap((c) => c.chapters) };
  }, [courses, ids]);
}
