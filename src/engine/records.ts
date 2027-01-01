import { useCourseCatalog } from '../store/courseStore';
import type { StudyPersistedState } from '../store/state';
import { useStudyStore } from '../store/useStudyStore';
import type { Chapter } from '../types/course';
import { chapterMastery } from '../utils/mastery';

/** What the assistant is told of one chapter. The engine keeps its own copy of the progress, which Tiwi never writes. */
export function learnerRecords(chapter: Chapter, state: StudyPersistedState, now: number) {
  const key = `${chapter.courseId}:${chapter.id}`;
  const own = <T>(map: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(map).filter(([k]) => k.startsWith(`${key}:`)));
  const { level, started } = chapterMastery(chapter, state, now);
  // Of a day, only how this chapter was rated: the rest of the check-in stays here
  const dayFeedbacks = Object.fromEntries(
    Object.entries(state.dayFeedbacks).flatMap(([date, f]) => (f.lessons[key] ? [[date, { lessons: { [key]: f.lessons[key] } }]] : []))
  );
  return {
    level,
    started,
    state: {
      readSections: own(state.readSections),
      quizResults: own(state.quizResults),
      sm2Cards: own(state.sm2Cards),
      highlights: own(state.highlights),
      dayFeedbacks,
    },
  };
}

/** Read at the moment of the request: undefined for a chapter the catalog does not have. */
export function useLearnerRecords(courseId: string, chapterId: string) {
  const { getChapter } = useCourseCatalog();
  const { state } = useStudyStore();
  return () => {
    const chapter = getChapter(courseId, chapterId);
    return chapter && learnerRecords(chapter, state, Date.now());
  };
}
