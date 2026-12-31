type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A mock exam not finished yet, kept so that leaving the screen or reloading does not lose it. */
export function examInProgress<T>(kind: 'quiz' | 'assisted', courseId: string, storage?: Storage) {
  const key = `kibo:exam:${kind}:${courseId}`;
  const on = () => storage ?? localStorage;
  return {
    load(): T | null {
      try {
        return JSON.parse(on().getItem(key) ?? 'null') as T | null;
      } catch {
        return null;
      }
    },
    save(exam: T): void {
      try {
        on().setItem(key, JSON.stringify(exam));
      } catch {
        // A full storage: the exam goes on, it just will not be found again
      }
    },
    clear(): void {
      try {
        on().removeItem(key);
      } catch {
        // Nothing to take away
      }
    },
  };
}
