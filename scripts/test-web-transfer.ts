import assert from 'node:assert/strict';
import { backupText, DEFAULT_PROFILE, readBackup } from '../src/store/profile';
import { DEFAULT_STATE, STORAGE_KEY } from '../src/store/state';
import { stageProgress } from '../src/store/webTransfer';

const checked = readBackup(backupText({ ...DEFAULT_STATE, updatedAt: 42 }, DEFAULT_PROFILE));
assert.ok(checked.ok);
const backup = checked.backup;
const emptyDesk = readBackup(backupText(backup.progress, DEFAULT_PROFILE, undefined, { term: { storageKey: 'empty-term' }, courses: [] }));
assert.ok(emptyDesk.ok);
assert.equal(emptyDesk.backup.catalog?.storageKey, 'empty-term');
assert.deepEqual(emptyDesk.backup.profile, backup.profile);
const blank = JSON.stringify(DEFAULT_STATE);
const data = new Map([[STORAGE_KEY, blank]]);
let full = false;
const storage = {
  get length() { return data.size; },
  key: (i: number) => [...data.keys()][i],
  getItem: (key: string) => data.get(key) ?? null,
  setItem(key: string, value: string) {
    if (full && !data.has(key)) throw new Error('quota');
    data.set(key, value);
  },
  removeItem: (key: string) => data.delete(key),
} as Storage;
for (const [key, value] of [[STORAGE_KEY, '{bad'], [STORAGE_KEY, JSON.stringify(backup.progress)], ['other-term', 'saved'], ['kibo:profile:v1', '{}']]) {
  data.set(key, value);
  const before = new Map(data);
  assert.equal(stageProgress(storage, backup), null);
  assert.deepEqual(data, before);
  data.clear(); data.set(STORAGE_KEY, blank);
}
full = true;
assert.throws(() => stageProgress(storage, backup), /quota/);
assert.deepEqual(data, new Map([[STORAGE_KEY, blank]]));
full = false;
const rollback = stageProgress(storage, backup);
assert.ok(rollback);
assert.equal(JSON.parse(data.get(STORAGE_KEY)!).updatedAt, 42);
assert.deepEqual(JSON.parse(data.get('kibo:profile:v1')!), backup.profile);
rollback();
assert.deepEqual(data, new Map([[STORAGE_KEY, blank]]));
