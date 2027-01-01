import { LANG_STORAGE_KEY } from '../i18n';
import { isEmptyCard, LEARNER_KEY } from './learner';
import { PROFILE_KEY, type Backup } from './profile';
import { DEFAULT_STATE, STORAGE_KEY } from './state';

export const KIBO = 'https://kibo.chouket.be';
export const TIWI = 'https://tiwi.chouket.be';
export const TRANSFER_LOCK = 'tiwi-web-transfer';

export function downloadBackup(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `atelier-study-progress-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// A first visit writes an empty sample. Anything else might be a student's work.
export function stageProgress(storage: Storage, backup: Backup): (() => void) | null {
  const key = backup.catalog?.storageKey ?? STORAGE_KEY;
  if (!key || [PROFILE_KEY, LEARNER_KEY, LANG_STORAGE_KEY, 'kibo-lang'].includes(key)) return null;
  const sample = storage.getItem(STORAGE_KEY);
  if (sample !== null && sample !== JSON.stringify(DEFAULT_STATE)) return null;
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i);
    if (name !== STORAGE_KEY && name !== LANG_STORAGE_KEY && name !== 'kibo-lang') return null;
  }
  const writes = new Map([[key, JSON.stringify(backup.progress)]]);
  if (backup.profile) writes.set(PROFILE_KEY, JSON.stringify(backup.profile));
  if (!isEmptyCard(backup.learner)) writes.set(LEARNER_KEY, JSON.stringify(backup.learner));
  const rollback = () => {
    for (const [name, text] of writes) {
      if (storage.getItem(name) !== text) continue;
      if (name === STORAGE_KEY && sample !== null) storage.setItem(name, sample);
      else storage.removeItem(name);
    }
  };
  try {
    for (const [name, text] of writes) {
      storage.setItem(name, text);
      if (storage.getItem(name) !== text) throw new Error('Storage write failed');
    }
    return rollback;
  } catch (error) {
    rollback();
    throw error;
  }
}
