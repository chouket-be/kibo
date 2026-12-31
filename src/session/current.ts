import { useSyncExternalStore } from 'react';
import type { StudyPurpose } from '../types/schedule';
import type { SessionStep, StepId } from './steps';

export interface Session {
  courseId: string;
  chapterId: string;
  purpose: StudyPurpose;
  startedAt: number;
  /** Fixed at the start: a right answer does not make its question disappear. */
  steps: SessionStep[];
  /** Sections read during the session. */
  read: string[];
  /** Steps the student moved on from. */
  passed: StepId[];
}

const KEY = 'kibo:work';
const listeners = new Set<() => void>();
let current: Session | null = null;
try {
  current = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null;
} catch {
  current = null;
}

export function setSession(next: Session | null): void {
  current = next;
  if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
  else sessionStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export const useSession = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current
  );
