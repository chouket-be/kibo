import { chapterWeight, Mastery, TARGET } from './mastery';
import type { ChapterOutlook, StudyPlan } from './planner';
import type { TermConfig } from '../term.config';

export type PriorityReason =
  | { kind: 'recurring' | 'errors' | 'failed' | 'level'; n: number }
  | { kind: 'unchecked' };

export interface Priority extends ChapterOutlook {
  score: number;
  daysLeft: number;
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
export function reviewPriority(plan: Pick<StudyPlan, 'chapters' | 'courses'>, weights?: TermConfig['chapterWeights']): Priority[] {
  const left = new Map(plan.courses.map((c) => [c.courseId, c.daysLeft]));
  return plan.chapters
    .flatMap((x): Priority[] => {
      const m = x.mastery;
      const known = left.get(x.courseId);
      const daysLeft = known !== undefined && Number.isFinite(known) ? known : UNDATED;
      if (!m.started || daysLeft < 0) return [];
      const score =
        chapterWeight(x.courseId, x.chapter.id, x.chapter.weight, weights) *
        ((gap(m.level) + gap(x.projected)) / 2) *
        (1 / (1 + daysLeft / 7)) *
        (1 + 0.25 * Math.min(2, m.recurring)) *
        (m.difficult ? 1.25 : 1);
      return score > 0 ? [{ ...x, score, daysLeft, reason: reasonOf(m) }] : [];
    })
    .sort((a, b) => b.score - a.score);
}
