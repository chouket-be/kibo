import { useSyncExternalStore } from 'react';

/** What is on screen that the address does not say. */
export interface OnScreen {
  exercise?: { id: string; marked: boolean };
  /** The student asked to explain the chapter in their own words. */
  talk?: 'recall' | 'oral';
}

const listeners = new Set<() => void>();
let current: OnScreen = {};

export function setOnScreen(patch: OnScreen): void {
  current = { ...current, ...patch };
  listeners.forEach((l) => l());
}

export const useOnScreen = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current
  );
