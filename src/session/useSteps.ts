import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import type { Route } from '../utils/router';
import { useSession } from './current';
import { sessionSteps } from './steps';

/** The session of the chapter on screen, if one is running. */
export function useSteps(route: Route) {
  const session = useSession();
  const { getChapter, engine, isEngineCourse } = useCourseCatalog();
  const { state } = useStudyStore();
  if (route.name !== 'chapter' || !session || session.courseId !== route.courseId || session.chapterId !== route.chapterId) return null;
  const chapter = getChapter(route.courseId, route.chapterId);
  if (!chapter) return null;
  const assistant = engine.present && isEngineCourse(route.courseId);
  const steps = sessionSteps(chapter, session.purpose, state, Date.now(), assistant, session.passed);
  // Two steps can share a tab: the one picked wins
  const current = steps.find((s) => s.id === session.step && s.tab === route.tab) ?? steps.find((s) => s.tab === route.tab);
  return { session, steps, current };
}
