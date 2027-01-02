export function writeText(storage: Storage, key: string, value: string | null): void {
  if (storage.getItem(key) === value) return;
  if (value === null) storage.removeItem(key);
  else storage.setItem(key, value);
  if (storage.getItem(key) !== value) throw new Error('Storage write could not be verified');
}

export type TextChange = [key: string, before: string | null, after: string | null];

/** Do not erase work another tab wrote after this operation started. */
export function rollbackText(storage: Storage, changes: readonly TextChange[]): void {
  let failed = false;
  for (let i = changes.length - 1; i >= 0; i--) {
    const [key, before, after] = changes[i];
    try {
      if (storage.getItem(key) === after) writeText(storage, key, before);
    } catch {
      failed = true;
    }
  }
  if (failed) throw new Error('Storage rollback could not be verified');
}

export const CATALOG_FALLBACK_KEY = 'study-atelier-catalog:v1';
export const CATALOG_REVISION_KEY = 'study-atelier-catalog:revision';
export const TRANSFER_PENDING_KEY = 'tiwi:transfer-pending:v1';
export const CALENDAR_LINKS_KEY = 'kibo:calendar-links:v1';

export function isProgressKey(key: string): boolean {
  return typeof key === 'string' && key.length > 0 && ![
    CATALOG_FALLBACK_KEY, CATALOG_REVISION_KEY, TRANSFER_PENDING_KEY, CALENDAR_LINKS_KEY,
    'kibo:profile:v1', 'kibo:learner:v1', 'kibo:device', 'tiwi-lang', 'kibo-lang',
    'kibo:welcomed', 'kibo:assistant', 'tiwi:copy-offer', 'tiwi:kept-dates',
  ].includes(key) && !/:before-(?:v\d+|engine)$/.test(key);
}
