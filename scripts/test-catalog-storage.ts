import assert from 'node:assert/strict';
import { SAMPLE, type StoredCatalog } from '../src/store/catalog';
import { CatalogChanged, catalogRevision, readCatalog, writeCatalog } from '../src/store/catalogStorage';
import { DEFAULT_PROFILE, readBackup, backupText } from '../src/store/profile';
import { DEFAULT_STATE, STORAGE_KEY } from '../src/store/state';
import { CATALOG_FALLBACK_KEY, CATALOG_REVISION_KEY } from '../src/store/storageText';
import { copyTransfer, hasPendingTransfer } from '../src/store/webTransfer';
import { db, fault, installStorage, local, resetStorage, storage } from './fake-storage';

installStorage();
const version = (title: string, updatedAt: number): StoredCatalog =>
  ({ term: SAMPLE.term, courses: [{ ...SAMPLE.courses[0], title }], updatedAt });
const title = async () => (await readCatalog())?.courses[0].title;
const old = version('Old', 1);
const next = version('Next', 2);
const other = version('Other tab', 3);
const rev = catalogRevision;

let n = 0;
async function test(name: string, run: () => Promise<void>) {
  resetStorage();
  try { await run(); n++; } catch (error) { throw new Error(name, { cause: error }); }
}

await test('a refused save keeps the old catalog', async () => {
  await writeCatalog(old, null);
  Object.assign(fault, { db: 'open', full: true });
  await assert.rejects(writeCatalog(next, rev(old)), /Full/);
  fault.db = null;
  assert.equal(await title(), 'Old');
});

await test('a tab never replaces the version another tab saved', async () => {
  await writeCatalog(old, null);
  await writeCatalog(other, rev(old));
  for (const stale of [next, null]) await assert.rejects(writeCatalog(stale, rev(old)), CatalogChanged);
  await assert.rejects(writeCatalog(next, null), CatalogChanged, 'nor does a tab that saw no catalog');
  assert.equal(await title(), 'Other tab');
  await writeCatalog(next, rev(other));
  assert.equal(await title(), 'Next');
});

await test('two tabs saving at once: one is refused', async () => {
  await writeCatalog(old, null);
  const results = await Promise.allSettled([writeCatalog(next, rev(old)), writeCatalog(other, rev(old))]);
  assert.deepEqual(results.map((r) => r.status), ['fulfilled', 'rejected']);
  assert.equal(await title(), 'Next');
});

await test('a stale tab that cannot open IndexedDB does not hide the newer catalog behind its fallback', async () => {
  await writeCatalog(old, null);
  await writeCatalog(other, rev(old));
  fault.db = 'open';
  await assert.rejects(writeCatalog(next, rev(old)), CatalogChanged);
  await assert.rejects(writeCatalog(next, catalogRevision(await readCatalog())), CatalogChanged, 'unreadable is not empty');
  fault.db = null;
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), null);
  assert.equal(await title(), 'Other tab');
});

await test('two tabs on the fallback: the stale one is refused', async () => {
  await writeCatalog(old, null);
  fault.db = 'open';
  await writeCatalog(other, rev(old));
  await assert.rejects(writeCatalog(next, rev(old)), CatalogChanged);
  await writeCatalog(null, rev(other));
  await assert.rejects(writeCatalog(next, rev(other)), CatalogChanged);
  assert.equal(await readCatalog(), null);
});

await test('a fallback written during a save in IndexedDB stops that save', async () => {
  await writeCatalog(old, null);
  // The mock commits right after: run the other tab when the last check is about to read the key.
  const getItem = storage.getItem;
  const fallback = JSON.stringify({ ...other, authoritative: true });
  storage.getItem = (key) => {
    // `writeCatalog` looks twice before its transaction; the third look is inside.
    if (key === CATALOG_FALLBACK_KEY && ++looks === 3) local.set(key, fallback);
    return getItem(key);
  };
  let looks = 0;
  try { await assert.rejects(writeCatalog(next, rev(old)), CatalogChanged); } finally { storage.getItem = getItem; }
  assert.equal(looks, 3);
  assert.equal(storage.getItem(CATALOG_REVISION_KEY), rev(old));
  assert.equal(await title(), 'Other tab');
});

await test('a failed commit falls back, and the fallback goes home once IndexedDB works', async () => {
  await writeCatalog(old, null);
  fault.db = 'commit';
  await writeCatalog(next, rev(old));
  assert.ok(storage.getItem(CATALOG_FALLBACK_KEY));
  assert.equal(await title(), 'Next');
  assert.ok(storage.getItem(CATALOG_FALLBACK_KEY), 'kept while it cannot be moved');
  fault.db = 'write';
  assert.equal(await title(), 'Next');
  assert.ok(storage.getItem(CATALOG_FALLBACK_KEY), 'kept when the move is not read back');

  // A full localStorage does not stop the move, nor a larger save after it.
  Object.assign(fault, { db: null, full: true });
  await writeCatalog(other, rev(next));
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), null);
  assert.deepEqual(db.get('active'), other);
  assert.equal(storage.getItem(CATALOG_REVISION_KEY), null, 'a revision that could not be written is not left outdated');
  assert.equal(await title(), 'Other tab');
});

await test('an interrupted move loses nothing', async () => {
  await writeCatalog(old, null);
  fault.db = 'open';
  await writeCatalog(next, rev(old));
  fault.db = null;
  const fallback = local.get(CATALOG_FALLBACK_KEY)!;
  await readCatalog();
  // Closed after the commit, before the removal.
  local.set(CATALOG_FALLBACK_KEY, fallback);
  assert.equal(await title(), 'Next');
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), null);
});

await test('a fallback another tab replaced during the move is kept', async () => {
  await writeCatalog(old, null);
  fault.db = 'open';
  await writeCatalog(next, rev(old));
  fault.db = null;
  const newer = JSON.stringify({ ...other, authoritative: true });
  fault.beforeCommit = () => local.set(CATALOG_FALLBACK_KEY, newer);
  assert.equal(await title(), 'Other tab');
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), newer);
  assert.equal(await title(), 'Other tab');
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), null);
});

await test('a catalog cleared on the fallback stays cleared, and its marker leaves', async () => {
  await writeCatalog(old, null);
  fault.db = 'open';
  await writeCatalog(null, rev(old));
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), 'null');
  fault.db = null;
  assert.equal(await readCatalog(), null);
  assert.deepEqual([local.size, db.size], [0, 0]);
  await writeCatalog(next, null);
  assert.equal(await title(), 'Next');
});

await test('legacy fallback migration keeps the newest copy and preserves ambiguous ties', async () => {
  local.set(CATALOG_FALLBACK_KEY, JSON.stringify(old));
  assert.equal(await title(), 'Old');
  assert.deepEqual(db.get('active'), old);
  local.set(CATALOG_FALLBACK_KEY, JSON.stringify(next));
  assert.equal(await title(), 'Next');
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), null);
  local.set(CATALOG_FALLBACK_KEY, JSON.stringify(old));
  assert.equal(await title(), 'Next');
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), null);
  const tie = JSON.stringify(version('Different', 2));
  local.set(CATALOG_FALLBACK_KEY, tie);
  assert.equal(await title(), 'Next');
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), tie);
  local.set(CATALOG_FALLBACK_KEY, '{damaged');
  assert.equal(await title(), 'Next');
  await writeCatalog(old, rev(next));
  assert.equal(await title(), 'Old');
  assert.equal(storage.getItem(CATALOG_FALLBACK_KEY), '{damaged');
});

resetStorage();
await writeCatalog(old, null);
const checked = readBackup(backupText({ ...DEFAULT_STATE, readSections: { synthetic: true } }, DEFAULT_PROFILE));
assert.ok(checked.ok);
const backup = checked.backup;
assert.equal(await copyTransfer(storage, SAMPLE, backup), false, 'a primary catalog is a transfer conflict');
resetStorage();
fault.db = 'commit';
await assert.rejects(copyTransfer(storage, SAMPLE, backup), /transaction aborted/);
assert.equal(await readCatalog(), null);
assert.equal(storage.getItem(STORAGE_KEY), null);
assert.equal(hasPendingTransfer(storage), false);

fault.db = null;
assert.equal(await copyTransfer(storage, SAMPLE, backup), true);
assert.equal((await readCatalog())?.courses[0].id, SAMPLE.courses[0].id);
assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)!).readSections, { synthetic: true });
assert.equal(await copyTransfer(storage, SAMPLE, backup), false);
assert.equal(storage.getItem(CATALOG_REVISION_KEY), catalogRevision(await readCatalog()));

console.log(`Catalog storage: ${n} tests passed`);
