import type { StudyPersistedState } from '../store/state';
import type { Chapter } from '../types/course';
import { chapterWeight, isOpenError, Mastery, TARGET } from './mastery';
import type { ChapterOutlook, StudyPlan } from './planner';
import { questionsBySection } from './sectionQuestions';
import type { TermConfig } from '../term.config';

export type PriorityReason =
  | { kind: 'recurring' | 'errors' | 'failed' | 'level'; n: number }
  | { kind: 'unchecked' };

export interface Priority extends ChapterOutlook {
  score: number;
  /** Undefined when the exam has no date yet. */
  daysLeft?: number;
  reason: PriorityReason;
}

/** Where an exam without a date stands: after those that are near. */
const UNDATED = 90;

function reasonOf(m: Mastery): PriorityReason {
  if (m.recurring) return { kind: 'recurring', n: m.recurring };
  if (m.openErrors) return { kind: 'errors', n: m.openErrors };
  if (m.failedExercises) return { kind: 'failed', n: m.failedExercises };
  if (m.toCheck) return { kind: 'unchecked' };
  return { kind: 'level', n: m.level };
}

const gap = (level: number) => Math.max(0, TARGET - level) / TARGET;

/**
 * What to review first, of what was already worked on. The gap counts both today and on the day of the exam:
 * the latter alone would hide every weak chapter the plan is expected to catch up.
 */
export function reviewPriority(
  plan: Pick<StudyPlan, 'chapters' | 'courses'>,
  weights?: TermConfig['chapterWeights'],
  undated: ReadonlySet<string> = new Set()
): Priority[] {
  const left = new Map(plan.courses.map((c) => [c.courseId, c.daysLeft]));
  return plan.chapters
    .flatMap((x): Priority[] => {
      const m = x.mastery;
      const known = left.get(x.courseId);
      const daysLeft = !undated.has(x.courseId) && known !== undefined && Number.isFinite(known) ? known : undefined;
      if (!m.started || (daysLeft ?? 0) < 0) return [];
      // Open mistakes are worth a look even on a chapter that reached the target
      const behind = Math.max((gap(m.level) + gap(x.projected)) / 2, m.openErrors || m.failedExercises ? 0.05 : 0);
      const score =
        chapterWeight(x.courseId, x.chapter.id, x.chapter.weight, weights) *
        behind *
        (1 / (1 + (daysLeft ?? UNDATED) / 7)) *
        (1 + 0.25 * Math.min(2, m.recurring)) *
        (m.difficult ? 1.25 : 1);
      return score > 0 ? [{ ...x, score, daysLeft, reason: reasonOf(m) }] : [];
    })
    .sort((a, b) => b.score - a.score);
}

/** Where « Revoir » leads: the first section with a mistake or an exercise not done alone. */
export function reviewTarget(chapter: Chapter, state: Pick<StudyPersistedState, 'quizResults' | 'exerciseGrades'>): { tab: 'study'; section?: string } {
  const key = `${chapter.courseId}:${chapter.id}`;
  const missed = new Set(chapter.quiz.filter((q) => isOpenError(state.quizResults[`${key}:${q.id}`])).map((q) => q.id));
  const questions = missed.size ? questionsBySection(chapter) : undefined;
  const section = chapter.sections.find(
    (s) =>
      questions?.[s.id].some((q) => missed.has(q.id)) ||
      s.exerciseIds?.some((id) => ['help', 'failed'].includes(state.exerciseGrades[`${key}:${id}`]?.grade ?? ''))
  );
  return { tab: 'study', ...(section ? { section: section.id } : {}) };
}
