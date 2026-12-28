import { CourseId } from '../types/course';

export interface Lab {
  id: string;
  courseId: CourseId;
  chapterId: string;
  title: string;
  /** Optional external URL / Colab ID for the original notebook. */
  colab: string;
  goal: string;
  /** Key takeaways for the exam (Markdown). */
  takeaways: string[];
}

export const LABS: Lab[] = [];

export const labsFor = (courseId: CourseId, chapterId: string) =>
  LABS.filter((l) => l.courseId === courseId && l.chapterId === chapterId);

/** Optional external HTML simulators placed under `public/cnp3/`, keyed by courseId -> chapterId. */
export const PROF_SIMS: Record<CourseId, Record<string, [string, string][]>> = {};

export const profSimsFor = (courseId: CourseId, chapterId: string): [string, string][] =>
  PROF_SIMS[courseId]?.[chapterId] ?? [];

export const courseProfSims = (courseId: CourseId): Record<string, [string, string][]> =>
  PROF_SIMS[courseId] ?? {};
