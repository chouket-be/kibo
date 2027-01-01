import { fingerprint, type Catalog, type StoredCatalog } from './catalog';
import { CATALOG_FALLBACK_KEY, CATALOG_REVISION_KEY, writeText } from './storageText';

const DB_NAME = 'study-atelier-catalog';
const STORE_NAME = 'catalog';
const RECORD_KEY = 'active';
const TRANSFER_KEY = 'web-transfer';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      req.onsuccess = () => req.result.close();
      reject(new Error('Catalog database is blocked'));
    };
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, result: (data: T) => void, abort: (error: unknown) => void) => void,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      let value: T;
      let failure: unknown;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Catalog transaction aborted'));
      const abort = (error: unknown) => { failure = error; tx.abort(); };
      try { run(tx.objectStore(STORE_NAME), data => { value = data; }, abort); }
      catch (error) { abort(error); }
    });
  } finally {
    db.close();
  }
}

function readRecord<T>(key: string): Promise<T | undefined> {
  return transaction<T | undefined>('readonly', (store, result) => {
    const request = store.get(key);
    request.onsuccess = () => result(request.result as T | undefined);
  });
}

/** The saved catalog is no longer the one this page read or wrote last. */
export class CatalogChanged extends Error {}

/** Names one saved version, so that a tab only replaces the version it knows. Null when nothing is saved. */
export const catalogRevision = (data: StoredCatalog | null): string | null =>
  data && fingerprint(JSON.stringify({ ...data, authoritative: undefined }));

/** Lets a tab that cannot open IndexedDB notice what another tab saved there. */
function noteRevision(revision: string | null): void {
  try {
    writeText(localStorage, CATALOG_REVISION_KEY, revision);
  } catch {
    // An outdated revision would let a stale tab through; a missing one stops it.
    try { localStorage.removeItem(CATALOG_REVISION_KEY); } catch { /* Storage is unavailable: no fallback can be written either. */ }
  }
}

interface Fallback {
  raw: string | null;
  data: StoredCatalog | null;
  /** Newer than IndexedDB, even once that is readable again. Copies of old versions are not. */
  authoritative: boolean;
}

function readFallback(): Fallback {
  const raw = localStorage.getItem(CATALOG_FALLBACK_KEY);
  if (raw === null || raw === 'null') return { raw, data: null, authoritative: raw !== null };
  try {
    const { authoritative, ...data } = JSON.parse(raw) as StoredCatalog & { authoritative?: true };
    if (Array.isArray(data.courses)) return { raw, data, authoritative: authoritative === true };
  } catch {
    // Damaged: left as it is.
  }
  return { raw, data: null, authoritative: false };
}

function writeFallback(next: StoredCatalog | null, expected: string | null): void {
  const { data, authoritative } = readFallback();
  const current = authoritative ? catalogRevision(data) : localStorage.getItem(CATALOG_REVISION_KEY) ?? catalogRevision(data);
  if (current !== expected) throw new CatalogChanged();
  writeText(localStorage, CATALOG_FALLBACK_KEY, next ? JSON.stringify({ ...next, authoritative: true }) : 'null');
}

function readPrimary(): Promise<StoredCatalog | null> {
  return transaction('readonly', (store, result) => {
    const request = store.get(RECORD_KEY);
    request.onsuccess = () => {
      const data: StoredCatalog | null = request.result ?? null;
      // Inside the transaction: no other tab can be saving a newer version.
      noteRevision(catalogRevision(data));
      result(data);
    };
  });
}

/** Replaces the IndexedDB copy, unless the fallback is no longer `fallbackRaw` by then. Returns what was saved. */
async function writePrimary(
  fallbackRaw: string | null,
  choose: (current: StoredCatalog | null) => StoredCatalog | null,
): Promise<StoredCatalog | null> {
  let noted = undefined as { before: string | null; revision: string | null } | undefined;
  try {
    return await transaction<StoredCatalog | null>('readwrite', (store, result, abort) => {
      const attempt = (step: () => void) => () => {
        try { step(); } catch (error) { abort(error); }
      };
      const request = store.get(RECORD_KEY);
      request.onsuccess = attempt(() => {
        const current: StoredCatalog | null = request.result ?? null;
        const next = choose(current);
        if (next) store.put(next, RECORD_KEY);
        else store.delete(RECORD_KEY);
        const check = store.get(RECORD_KEY);
        check.onsuccess = attempt(() => {
          const revision = catalogRevision(next);
          if (catalogRevision(check.result ?? null) !== revision) throw new Error('Catalog was not saved');
          // These two run together, before the commit: a tab using the fallback is either seen here or sees this.
          if (localStorage.getItem(CATALOG_FALLBACK_KEY) !== fallbackRaw) throw new CatalogChanged();
          noted = { before: catalogRevision(current), revision };
          noteRevision(revision);
          result(next);
        });
      });
    });
  } catch (error) {
    if (noted && localStorage.getItem(CATALOG_REVISION_KEY) === noted.revision) noteRevision(noted.before);
    throw error;
  }
}

/** Moves the fallback into IndexedDB. It is only removed once a new transaction has read the same thing back. */
async function retireFallback(): Promise<void> {
  const { raw, data, authoritative } = readFallback();
  if (!authoritative && !data) return;
  const saved = await writePrimary(raw, (current) => {
    if (authoritative || !current) return data;
    if (!data || catalogRevision(current) === catalogRevision(data)) return current;
    if (data.updatedAt > current.updatedAt) return data;
    if (data.updatedAt < current.updatedAt) return current;
    // Legacy copies with no reliable order must both survive migration.
    throw new CatalogChanged();
  });
  if (catalogRevision(await readPrimary()) !== catalogRevision(saved)) throw new CatalogChanged();
  if (localStorage.getItem(CATALOG_FALLBACK_KEY) === raw) writeText(localStorage, CATALOG_FALLBACK_KEY, null);
}

export async function readCatalog(): Promise<StoredCatalog | null> {
  // Still usable where it is when IndexedDB refuses it.
  await retireFallback().catch(() => undefined);
  const primary = () => readPrimary().catch(() => null);
  try {
    const { data, authoritative } = readFallback();
    return authoritative ? data : await primary() ?? data;
  } catch {
    return primary();
  }
}

/** Saves over the version named `expected` only, and returns the name of the new one. */
export async function writeCatalog(data: StoredCatalog | null, expected: string | null): Promise<string | null> {
  await retireFallback().catch(() => undefined);
  const fallback = readFallback();
  if (fallback.authoritative || fallback.data) {
    writeFallback(data, expected);
    return catalogRevision(data);
  }
  try {
    await writePrimary(fallback.raw, (current) => {
      if (catalogRevision(current) !== expected) throw new CatalogChanged();
      return data;
    });
  } catch (error) {
    if (error instanceof CatalogChanged) throw error;
    writeFallback(data, expected);
  }
  return catalogRevision(data);
}

export const committedTransfer = () => readRecord<string>(TRANSFER_KEY);

/** A transfer cannot fall back or upsert. Its marker must commit with the catalog, even for progress-only copies. */
export function insertTransfer(catalog: Catalog | null, id: string, stage: () => boolean): Promise<boolean> {
  const record: StoredCatalog | null = catalog && { term: catalog.term, courses: catalog.courses, updatedAt: Date.now() };
  return transaction<boolean>('readwrite', (store, result, abort) => {
    result(false);
    const existing = store.count();
    existing.onsuccess = () => {
      if (existing.result) return;
      try {
        if (record) store.add(record, RECORD_KEY);
        store.add(id, TRANSFER_KEY);
        const check = store.get(RECORD_KEY);
        check.onsuccess = () => {
          try {
            if (catalogRevision(check.result ?? null) !== catalogRevision(record)) throw new Error('Catalog was not saved');
            // No local write may occur before the add and readback above are successful.
            if (!stage()) return abort(new TransferConflict());
            result(true);
          } catch (error) { abort(error); }
        };
      } catch (error) { abort(error); }
    };
  }).then(inserted => {
    if (inserted) noteRevision(catalogRevision(record));
    return inserted;
  }, error => {
    if (error instanceof TransferConflict) return false;
    throw error;
  });
}

class TransferConflict extends Error {}
