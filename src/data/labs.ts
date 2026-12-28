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

export const LABS: Lab[] = [
  {
    id: 'ttl-forwarding',
    courseId: 'sample-101',
    chapterId: 'ch01',
    title: 'Forward a packet by hand, then in Python',
    colab: '',
    goal: 'Apply longest-prefix match and the TTL rule at each router.',
    takeaways: [
      'Among all matching routes, the longest prefix wins.',
      'A router decrements the TTL and discards the packet at 0, so crossing three routers takes an initial TTL of at least 4.',
    ],
  },
];

export const labsFor = (courseId: CourseId, chapterId: string) =>
  LABS.filter((l) => l.courseId === courseId && l.chapterId === chapterId);

/**
 * HTML simulators placed under `public/cnp3/`, keyed by courseId -> chapterId.
 * `self-contained` marks a bundled page with no relative assets: it is loaded by the app, so it also opens offline.
 */
export type ProfSim = [id: string, title: string, load?: 'self-contained'];

export const PROF_SIMS: Record<CourseId, Record<string, ProfSim[]>> = {
  'sample-101': { ch01: [['ip-ttl-forwarding', 'Packet forwarding and TTL', 'self-contained']] },
};

export const profSimsFor = (courseId: CourseId, chapterId: string): ProfSim[] =>
  PROF_SIMS[courseId]?.[chapterId] ?? [];

export const courseProfSims = (courseId: CourseId): Record<string, ProfSim[]> =>
  PROF_SIMS[courseId] ?? {};
