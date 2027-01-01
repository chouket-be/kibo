import type { StudyPersistedState } from '../store/state';
import type { Chapter } from '../types/course';
import type { Session } from './current';
import { stepDone, workedItems, type SessionStep } from './steps';

export interface SessionProgress {
  lines: { step: SessionStep; worked: string[]; done: boolean }[];
  next: SessionStep | undefined;
  status: 'started' | 'partial' | 'complete';
}

export function sessionProgress(session: Pick<Session, 'steps' | 'startedAt' | 'read' | 'talks'>, chapter: Chapter, state: StudyPersistedState): SessionProgress {
  const lines = session.steps.map((step) => {
    const worked = workedItems(step, chapter, state, session.startedAt, session.read);
    const talk = step.id === 'recall' || step.id === 'oral' ? session.talks?.[step.id] : undefined;
    const done = step.items.length
      ? worked.length === step.items.length
      : talk === 'done' || stepDone(step, chapter, state, session.startedAt, session.read);
    const started = done || worked.length > 0 || talk === 'opened';
    return { step, worked, done, started };
  });
  const next = lines.find((line) => !line.done)?.step;
  const status = lines.length && !next ? 'complete' : lines.some((line) => line.started) ? 'partial' : 'started';
  return { lines, next, status };
}
