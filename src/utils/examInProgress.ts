type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** What tells two attempts apart, and one handed in from one still running. */
type Attempt = { endsAt: number; submittedAt?: number };

/** The same attempt already handed in, by this screen before a reload or by another tab. */
export const alreadySubmitted = (stored: Attempt | null, endsAt: number): boolean =>
  stored?.submittedAt !== undefined && stored.endsAt === endsAt;

/** Keeps a handed-in copy for its report, without replacing a newer exam. */
export function keepSubmitted<T extends Attempt>(store: { load(): T | null; save(exam: T): void; clear(): void }, exam: T): void {
  const stored = store.load();
  if (stored && stored.endsAt !== exam.endsAt) return;
  store.save(exam);
  // If the storage refused it, the running exam must not come back and be recorded a second time
  if (!alreadySubmitted(store.load(), exam.endsAt)) store.clear();
}

const PREFIX = 'kibo:exam:';

/** Every mock exam kept on this device, as stored: for the backup. */
export function savedExams(): Record<string, string> {
  const found: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) found[key] = localStorage.getItem(key)!;
    }
  } catch {
    // No storage: nothing was kept
  }
  return found;
}

/** The exams of a backup that a screen can open: a damaged one is left out. */
export function readExams(raw: unknown): [key: string, text: string][] {
  if (typeof raw !== 'object' || !raw) return [];
  return Object.entries(raw as Record<string, string>).filter(([key, text]) => {
    try {
      const exam = JSON.parse(text);
      return Array.isArray(key.startsWith(`${PREFIX}quiz:`) ? exam.items : key.startsWith(`${PREFIX}assisted:`) ? exam.questions : null);
    } catch {
      return false;
    }
  });
}

/** True when `here` is a later attempt than `there`, which must not replace it. */
export function laterExam(here: string, there: string): boolean {
  const at = (text: string) => {
    try {
      const exam = JSON.parse(text) as { endsAt?: number; since?: number };
      return exam.endsAt ?? exam.since ?? 0;
    } catch {
      return 0;
    }
  };
  return at(here) > at(there);
}

/** A mock exam not finished yet, kept so that leaving the screen or reloading does not lose it. */
export function examInProgress<T>(kind: 'quiz' | 'assisted', courseId: string, storage?: Storage) {
  const key = `${PREFIX}${kind}:${courseId}`;
  const on = () => storage ?? localStorage;
  const event = `${key}:changed`;
  const writer = {};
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
    async replace(expected: T | null, next: T | null): Promise<'saved' | 'conflict' | 'unavailable'> {
      const write = () => {
        const target = on();
        const raw = target.getItem(key);
        if (raw !== (expected === null ? null : JSON.stringify(expected))) {
          if (expected !== null || raw === null) return 'conflict' as const;
          try {
            if (JSON.parse(raw) !== null) return 'conflict' as const;
          } catch {
            // load() treats an unreadable entry as absent.
          }
        }
        if (next === null) target.removeItem(key);
        else target.setItem(key, JSON.stringify(next));
        return 'saved' as const;
      };
      try {
        const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
        const result = locks ? await locks.request(key, write) : write();
        if (result === 'saved' && !storage) window.dispatchEvent(new CustomEvent(event, { detail: writer }));
        return result;
      } catch {
        return 'unavailable';
      }
    },
    subscribe(change: () => void): () => void {
      const otherTab = (e: StorageEvent) => { if (e.key === key || e.key === null) change(); };
      const sameTab = (e: Event) => { if ((e as CustomEvent).detail !== writer) change(); };
      window.addEventListener('storage', otherTab);
      window.addEventListener(event, sameTab);
      return () => {
        window.removeEventListener('storage', otherTab);
        window.removeEventListener(event, sameTab);
      };
    },
  };
}
