import { addToCard, deviceId, loadCard, saveCard, type Entry } from './learner';

const DB_NAME = 'kibo-journal';
const STORE = 'entries';

const open = () =>
  new Promise<IDBDatabase>((done, fail) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { autoIncrement: true });
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });

async function run(mode: IDBTransactionMode, job: (store: IDBObjectStore) => void): Promise<void> {
  const db = await open();
  await new Promise<void>((done, fail) => {
    const tx = db.transaction(STORE, mode);
    job(tx.objectStore(STORE));
    tx.oncomplete = () => done();
    tx.onerror = () => fail(tx.error);
  }).finally(() => db.close());
}

/** One line of the journal, never changed afterwards, and the card that sums it up. */
export function record(entry: Entry): void {
  saveCard(addToCard(loadCard(), deviceId(), entry));
  // A browser that refuses the journal (private window) still keeps the card
  if (typeof indexedDB !== 'undefined') void run('readwrite', (s) => s.add(entry)).catch(() => {});
}

export async function eraseLearner(): Promise<void> {
  saveCard(null);
  if (typeof indexedDB !== 'undefined') await run('readwrite', (s) => s.clear());
}
