import assert from 'node:assert/strict';
import { backupText, DEFAULT_PROFILE, readBackup } from '../src/store/profile';
import { DEFAULT_STATE, STORAGE_KEY } from '../src/store/state';
import { recoverTransfer, stageProgress } from '../src/store/webTransfer';

const checked = readBackup(backupText({ ...DEFAULT_STATE, updatedAt: 42 }, DEFAULT_PROFILE));
assert.ok(checked.ok);
const backup = checked.backup;
assert.ok(backup.exportedAt && backup.exportedAt > 42);
assert.equal(backup.progress.updatedAt, 42, 'export does not advance the sync clock');
const legacy = readBackup(JSON.stringify(DEFAULT_STATE));
assert.ok(legacy.ok && legacy.backup.exportedAt === undefined);
const emptyDesk = readBackup(backupText(backup.progress, DEFAULT_PROFILE, undefined, { term: { storageKey: 'empty-term' }, courses: [] }));
assert.ok(emptyDesk.ok);
assert.equal(emptyDesk.backup.catalog?.storageKey, 'empty-term');
assert.deepEqual(emptyDesk.backup.profile, backup.profile);
assert.equal(readBackup(backupText(backup.progress, null, undefined, {
  term: { storageKey: 'kibo:calendar-links:v1' }, courses: [],
})).ok, false);
const blank = JSON.stringify(DEFAULT_STATE);
let data = new Map([[STORAGE_KEY, blank]]);
let refuse: string | null = null;
let interrupted: Map<string, string> | undefined;
const storage = {
  get length() { return data.size; },
  key: (i: number) => [...data.keys()][i],
  getItem: (key: string) => data.get(key) ?? null,
  setItem(key: string, value: string) {
    if (key === refuse) throw new Error('quota');
    data.set(key, value);
    if (key === STORAGE_KEY) interrupted = new Map(data);
  },
  removeItem: (key: string) => data.delete(key),
} as Storage;
for (const [key, value] of [[STORAGE_KEY, '{bad'], [STORAGE_KEY, JSON.stringify(backup.progress)], ['other-term', 'saved'], ['kibo:profile:v1', '{}'], ['kibo:calendar-links:v1', '[]']]) {
  data.set(key, value);
  const before = new Map(data);
  assert.equal(stageProgress(storage, backup, 'test-copy'), false);
  assert.deepEqual(data, before);
  data = new Map([[STORAGE_KEY, blank]]);
}
const uncommitted = async () => undefined;
refuse = 'kibo:profile:v1';
assert.throws(() => stageProgress(storage, backup, 'test-copy'), /quota/);
assert.equal(await recoverTransfer(storage, uncommitted), 'rolled-back');
assert.deepEqual(data, new Map([[STORAGE_KEY, blank]]));
refuse = null;
assert.equal(stageProgress(storage, backup, 'test-copy'), true);

// Snapshot the storage as it would look after a hard close partway through staging.
assert.ok(interrupted);
data = interrupted;
assert.equal(await recoverTransfer(storage, uncommitted), 'rolled-back');
assert.deepEqual(data, new Map([[STORAGE_KEY, blank]]));

assert.equal(stageProgress(storage, backup, 'test-copy'), true);
await assert.rejects(recoverTransfer(storage, async () => { throw new Error('IDB temporarily inaccessible'); }));
assert.equal(await recoverTransfer(storage, async () => 'test-copy'), 'finished');
assert.equal(JSON.parse(data.get(STORAGE_KEY)!).updatedAt, 42);
assert.deepEqual(JSON.parse(data.get('kibo:profile:v1')!), backup.profile);
assert.equal(await recoverTransfer(storage, uncommitted), 'none');

// An old page that ignores Web Locks may have written since staging. Never undo that write.
data = new Map();
assert.equal(stageProgress(storage, backup, 'test-copy'), true);
const concurrent = JSON.stringify({ ...DEFAULT_STATE, readSections: { concurrent: true } });
data.set(STORAGE_KEY, concurrent);
assert.equal(await recoverTransfer(storage, uncommitted), 'conflict');
assert.deepEqual(data, new Map([[STORAGE_KEY, concurrent]]));
