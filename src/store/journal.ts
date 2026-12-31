import { addToCard, deviceId, forgetCourse, forgetHabits, loadCard, saveCard, type CourseName, type Entry } from './learner';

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
export function record(entry: Entry, name?: CourseName): void {
  saveCard(addToCard(loadCard(), deviceId(), entry, name));
  // A browser that refuses the journal (private window) still keeps the card
  if (typeof indexedDB !== 'undefined') void run('readwrite', (s) => s.add(entry)).catch(() => {});
}

const has = () => typeof indexedDB !== 'undefined';

/** One course: its card and its lines of the journal. */
export async function eraseCourse(courseId: string): Promise<void> {
  saveCard(forgetCourse(loadCard(), courseId));
  if (has())
    await run('readwrite', (s) => {
      s.openCursor().onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) return;
        if ((cursor.value as Entry).chapter.startsWith(`${courseId}:`)) cursor.delete();
        cursor.continue();
      };
    });
}

/** The habits come from the time of every line: the whole journal goes. The course cards stay. */
export async function eraseHabits(): Promise<void> {
  saveCard(forgetHabits(loadCard()));
  if (has()) await run('readwrite', (s) => s.clear());
}
