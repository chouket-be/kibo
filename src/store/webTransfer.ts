import { LANG_STORAGE_KEY } from '../i18n';
import type { Catalog } from './catalog';
import { committedTransfer, insertTransfer } from './catalogStorage';
import { isEmptyCard, LEARNER_KEY } from './learner';
import { PROFILE_KEY, type Backup } from './profile';
import { DEFAULT_STATE, STORAGE_KEY } from './state';
import { isProgressKey, rollbackText, TRANSFER_PENDING_KEY, writeText, type TextChange } from './storageText';

export const KIBO = 'https://kibo.chouket.be';
export const TIWI = 'https://tiwi.chouket.be';
export const TRANSFER_LOCK = 'tiwi-web-transfer';

export const backupExclusions = {
  fr: 'Les abonnements aux calendriers (dont les liens privés) et le journal détaillé ne sont pas inclus.',
  en: 'Calendar subscriptions (including private links) and the detailed activity journal are not included.',
};

export const reconnectCalendars = {
  fr: 'Reconnecter mes calendriers',
  en: 'Reconnect my calendars',
};

// The browser does not say whether the file was saved
const downloadRequested = {
  fr: 'Téléchargement demandé : vérifie que le fichier est bien arrivé.',
  en: 'Download requested: check that the file has arrived.',
};

export function downloadBackup(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `tiwi-study-progress-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  const note = document.createElement('div');
  note.className = 'tiwi-toast';
  note.setAttribute('role', 'status');
  // Inside an open dialog, or it would be drawn under it
  (document.querySelector('dialog[open]') ?? document.body).append(note);
  // Filled once it is on the page, so that a screen reader announces it
  window.setTimeout(() => { note.textContent = downloadRequested[document.documentElement.lang === 'en' ? 'en' : 'fr']; }, 100);
  window.setTimeout(() => note.remove(), 6000);
}

interface TransferJournal {
  id: string;
  changes: TextChange[];
}

export function hasPendingTransfer(storage: Storage): boolean {
  return storage.getItem(TRANSFER_PENDING_KEY) !== null;
}

// A first visit writes an empty sample. Anything else might be a student's work.
export function stageProgress(storage: Storage, backup: Backup, id: string): boolean {
  const key = backup.catalog?.storageKey ?? STORAGE_KEY;
  if (!isProgressKey(key)) return false;
  const sample = storage.getItem(STORAGE_KEY);
  if (sample !== null && sample !== JSON.stringify(DEFAULT_STATE)) return false;
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i);
    if (name !== STORAGE_KEY && name !== LANG_STORAGE_KEY && name !== 'kibo-lang') return false;
  }
  const changes: TextChange[] = [[key, key === STORAGE_KEY ? sample : null, JSON.stringify(backup.progress)]];
  if (backup.profile) changes.push([PROFILE_KEY, null, JSON.stringify(backup.profile)]);
  if (!isEmptyCard(backup.learner)) changes.push([LEARNER_KEY, null, JSON.stringify(backup.learner)]);
  // Persist the undo information before any data crosses the storage boundary.
  writeText(storage, TRANSFER_PENDING_KEY, JSON.stringify({ id, changes } satisfies TransferJournal));
  for (const [name, before, value] of changes) {
    if (storage.getItem(name) !== before) throw new Error('Destination changed during the transfer');
    writeText(storage, name, value);
  }
  return true;
}

export type TransferRecoveryStatus = 'none' | 'finished' | 'rolled-back' | 'conflict';

/** Run under the transfer lock before boot or a retry, even after a hard close. */
export async function recoverTransfer(
  storage: Storage,
  readCommit: () => Promise<string | undefined> = committedTransfer,
): Promise<TransferRecoveryStatus> {
  const raw = storage.getItem(TRANSFER_PENDING_KEY);
  if (raw === null) return 'none';
  const { id, changes }: TransferJournal = JSON.parse(raw);
  if (typeof id !== 'string' || !Array.isArray(changes) || changes.length < 1 || changes.length > 3 ||
    changes.some(([key, before, after], index) => (
      typeof after !== 'string' ||
      (index === 0 ? !isProgressKey(key) || (before !== null && (key !== STORAGE_KEY || before !== JSON.stringify(DEFAULT_STATE))) :
        (key !== PROFILE_KEY && key !== LEARNER_KEY) || before !== null)
    ))) throw new Error('Unrecognized transfer record');

  const committed = await readCommit() === id;
  const changed = changes.some(([key, before, after]) => {
    const current = storage.getItem(key);
    return current !== after && (committed || current !== before);
  });
  if (!committed) rollbackText(storage, changes);
  writeText(storage, TRANSFER_PENDING_KEY, null);
  return changed ? 'conflict' : committed ? 'finished' : 'rolled-back';
}

export async function copyTransfer(storage: Storage, catalog: Catalog | null, backup: Backup): Promise<boolean> {
  const recovered = await recoverTransfer(storage);
  if (recovered === 'finished') return false;
  if (recovered === 'conflict') throw new Error('Destination changed during the interrupted transfer');
  const id = crypto.randomUUID();
  try {
    if (!await insertTransfer(catalog, id, () => stageProgress(storage, backup, id))) return false;
  } catch (error) {
    await recoverTransfer(storage);
    throw error;
  }
  if (await recoverTransfer(storage) !== 'finished') throw new Error('Transfer commit could not be verified');
  return true;
}
