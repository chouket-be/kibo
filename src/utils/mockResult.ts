import type { QuizQuestion } from '../types/course';

/** What one question of a handed-in mock exam counts as. `pending`: a short answer the student has not judged yet. */
export type Outcome = 'right' | 'wrong' | 'blank' | 'pending';

export interface MockAnswers {
  mcq?: number[];
  tf?: boolean;
  draft?: string;
  selfGrade?: boolean;
}

export function outcomeOf(q: QuizQuestion, a: MockAnswers): Outcome {
  if (q.type === 'mcq') {
    if (!a.mcq?.length) return 'blank';
    const expected = Array.isArray(q.answer) ? q.answer : [q.answer];
    return expected.length === a.mcq.length && expected.every((v) => a.mcq!.includes(v)) ? 'right' : 'wrong';
  }
  if (q.type === 'tf') return a.tf === undefined ? 'blank' : a.tf === q.answer ? 'right' : 'wrong';
  if (!a.draft?.trim()) return 'blank';
  return a.selfGrade === undefined ? 'pending' : a.selfGrade ? 'right' : 'wrong';
}

export function tally(outcomes: Outcome[]): Record<Outcome, number> {
  const out = { right: 0, wrong: 0, blank: 0, pending: 0 };
  for (const o of outcomes) out[o]++;
  return out;
}
