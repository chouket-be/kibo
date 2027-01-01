// Synthetic localStorage and IndexedDB for the tests, with the failures a browser can have.

export const local = new Map<string, string>();
export const db = new Map<string, unknown>();
export const fault: {
  /** `open`: cannot be opened. `write`: a put is lost. `commit`: the transaction fails at its end. */
  db: 'open' | 'write' | 'commit' | null;
  /** localStorage refuses every new value. */
  full: boolean;
  /** Called once, when the next readwrite transaction is about to commit: what another tab does then. */
  beforeCommit: (() => void) | null;
} = { db: null, full: false, beforeCommit: null };

export const storage = {
  get length() { return local.size; },
  key: (i: number) => [...local.keys()][i] ?? null,
  getItem: (key: string) => local.get(key) ?? null,
  setItem(key: string, value: string) {
    if (fault.full) throw new DOMException('Full', 'QuotaExceededError');
    local.set(key, value);
  },
  removeItem: (key: string) => void local.delete(key),
} as Storage;

/** Transactions run one after the other, and only a commit publishes what they wrote. */
let last: Promise<void> = Promise.resolve();

function transaction(_name: string, mode: string) {
  let staged: Map<string, unknown>;
  let aborted = false;
  const requests: (() => void)[] = [];
  const tx = {
    oncomplete: () => {}, onabort: () => {}, error: null,
    abort() { aborted = true; },
    objectStore: () => ({
      get: (key: string) => request(() => staged.get(key)),
      count: () => request(() => staged.size),
      put: (value: unknown, key: string) => request(() => { if (fault.db !== 'write') staged.set(key, structuredClone(value)); }),
      add: (value: unknown, key: string) => request(() => staged.set(key, structuredClone(value))),
      delete: (key: string) => request(() => staged.delete(key)),
    }),
  };
  function request(operation: () => unknown) {
    const req = { result: undefined as unknown, onsuccess: () => {} };
    requests.push(() => { req.result = operation(); req.onsuccess(); });
    return req;
  }
  last = last.then(async () => {
    staged = new Map(db);
    while (requests.length && !aborted) {
      await null;
      requests.shift()!();
    }
    if (mode === 'readwrite' && !aborted) {
      const other = fault.beforeCommit;
      fault.beforeCommit = null;
      other?.();
      if (fault.db === 'commit') aborted = true;
      else {
        db.clear();
        for (const [key, value] of staged) db.set(key, value);
      }
    }
    queueMicrotask(() => aborted ? tx.onabort() : tx.oncomplete());
  });
  return tx;
}

const open = () => {
  const request = { result: { transaction, close() {} }, error: new Error('Database unavailable'), onsuccess: () => {}, onerror: () => {} };
  queueMicrotask(() => fault.db === 'open' ? request.onerror() : request.onsuccess());
  return request;
};

export function installStorage(): void {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open } });
}

export function resetStorage(): void {
  local.clear();
  db.clear();
  Object.assign(fault, { db: null, full: false, beforeCommit: null });
}
