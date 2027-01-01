// The saved format changes one step at a time; a save from a newer Tiwi is never touched.
import assert from 'node:assert/strict';
import { isNewer, migrate, MIGRATIONS, type Step } from '../src/store/migrations';
import { engineProgress } from '../src/engine/client';
import { readBackup } from '../src/store/profile';
import { mergeStates } from '../src/store/merge';
import { isValidStatePayload } from '../functions/api/sync';
import { DEFAULT_STATE, copyMissing, exportText, loadState, restoreRefused, saveState, storedIsNewer } from '../src/store/state';

{
  const key = 'quota-progress';
  const previous = JSON.stringify(DEFAULT_STATE);
  const updated = { ...DEFAULT_STATE, readSections: { 'synthetic:chapter:section': true } };
  const data = new Map([[key, previous]]);
  let refuse = true;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (name: string) => data.get(name) ?? null,
      setItem: (name: string, text: string) => { if (!refuse) data.set(name, text); },
    },
  });
  assert.equal(saveState(updated, key), false, 'a successful call without durable data is a failure');
  assert.equal(data.get(key), previous);
  refuse = false;
  assert.ok(saveState(updated, key));
  assert.deepEqual(loadState(key).readSections, { 'synthetic:chapter:section': true });
  assert.equal(saveState(DEFAULT_STATE, key, previous), false, 'a stale tab must leave newer saved progress alone');
  assert.deepEqual(loadState(key).readSections, { 'synthetic:chapter:section': true });
  Reflect.deleteProperty(globalThis, 'localStorage');
}

const store = new Map<string, string>();
/** No room left for a second copy of the progress. */
let full = false;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, text: string) => {
      if (full && key.includes(':before-')) throw new Error('quota');
      store.set(key, text);
    },
  },
});

let n = 0;
const test = (name: string, fn: () => void) => {
  store.clear();
  try {
    fn();
    n++;
  } catch (err) {
    console.error('FAIL', name, (err as Error).message);
    process.exitCode = 1;
  }
};
/** As if this Tiwi had one more format than the released one. */
const withStep = (step: Step, fn: () => void) => {
  MIGRATIONS.push(step);
  try {
    fn();
  } finally {
    MIGRATIONS.pop();
  }
};

test('steps run in order, and no version means 1', () => {
  const steps: Step[] = [(s) => ({ ...s, renamed: s.old }), (s) => ({ ...s, twice: s.renamed })];
  assert.deepEqual(migrate({ version: 1, old: 'a' }, steps), { version: 3, old: 'a', renamed: 'a', twice: 'a' });
  assert.equal(migrate({ old: 'a' }, steps).version, 3);
});

test('what was set aside survives a conversion, a merge and the online check', () => {
  const hidden = { 'c:ch1:f1:card': true };
  store.set('k', JSON.stringify({ version: 1, hidden, updatedAt: 1 }));
  withStep((s) => s, () => {
    const loaded = loadState('k');
    assert.deepEqual(loaded.hidden, hidden);
    saveState(loaded, 'k');
    assert.deepEqual(loadState('k').hidden, hidden);
    assert.deepEqual(mergeStates(loaded, { ...DEFAULT_STATE, version: loaded.version }).state.hidden, hidden);
    assert.equal(isValidStatePayload(loaded), true);
  });
});

test('a newer save is recognised and not converted', () => {
  assert.equal(isNewer({ version: 2 }, []), true);
  assert.equal(isNewer({ version: 1 }, []), false);
  assert.throws(() => migrate({ version: 2 }, []));
});

test('a newer save is never written over', () => {
  const newer = JSON.stringify({ version: 99, readSections: { a: true } });
  store.set('k', newer);
  assert.deepEqual(loadState('k'), DEFAULT_STATE);
  saveState(DEFAULT_STATE, 'k');
  assert.equal(store.get('k'), newer);
});

test('the text from before a conversion is kept once', () => {
  const old = JSON.stringify({ version: 1, readSections: { a: true } });
  store.set('k', old);
  withStep((s) => ({ ...s, readSections: { b: true } }), () => {
    assert.deepEqual(loadState('k').readSections, { b: true });
    saveState(loadState('k'), 'k');
    loadState('k');
    assert.equal(store.get('k:before-v1'), old);
    assert.equal(JSON.parse(store.get('k')!).version, 2);
  });
});

test('a conversion that fails leaves the save as it was', () => {
  const old = JSON.stringify({ version: 1, readSections: { a: true } });
  store.set('k', old);
  withStep(() => { throw new Error('broken'); }, () => {
    saveState(loadState('k'), 'k');
    assert.equal(store.get('k'), old);
  });
});

test('a backup from newer Tiwi reports why it is refused; a partial older backup is converted', () => {
  const backup = (version: number) => JSON.stringify({ version, readSections: { a: true }, theme: 'nordic' });
  assert.deepEqual(readBackup(backup(99)), { ok: false, reason: 'newer' });
  withStep((s) => ({ ...s, readSections: { b: true } }), () => {
    const checked = readBackup(backup(1));
    assert.ok(checked.ok);
    assert.deepEqual(checked.backup.progress.readSections, { b: true });
    assert.equal(checked.backup.progress.theme, 'dark');
  });
});

test('exporting while blocked gives the stored save, not the empty one on screen', () => {
  const newer = JSON.stringify({ version: 99, readSections: { a: true } });
  store.set('k', newer);
  assert.equal(storedIsNewer('k'), true);
  assert.equal(exportText('k', () => 'screen'), newer);
  store.set('k', JSON.stringify(DEFAULT_STATE));
  assert.equal(storedIsNewer('k'), false);
  assert.equal(exportText('k', () => 'screen'), 'screen');
});

test('a backup is refused before anything is restored when a newer save would stay', () => {
  store.set('other', JSON.stringify({ version: 99 }));
  assert.equal(restoreRefused(true, undefined), true);
  assert.equal(restoreRefused(false, 'other'), true);
  assert.equal(restoreRefused(false, 'empty'), false);
  assert.equal(restoreRefused(false, undefined), false);
});

test('with no room for the copy, progress is still shown, the save stays and it is said', () => {
  const old = JSON.stringify({ version: 1, readSections: { a: true } });
  store.set('k', old);
  withStep((s) => s, () => {
    full = true;
    try {
      assert.deepEqual(loadState('k').readSections, { a: true });
      saveState(DEFAULT_STATE, 'k');
      assert.equal(store.get('k'), old);
      assert.equal(copyMissing('k'), true);
    } finally {
      full = false;
    }
    loadState('k');
    assert.equal(copyMissing('k'), false);
  });
});

test('engine progress that cannot be read is left out, not an error', () => {
  assert.equal(engineProgress({ version: 99 }), null);
  assert.equal(engineProgress(null), null);
  assert.equal(engineProgress({ version: 1, readSections: { a: true } })?.readSections.a, true);
});

console.log(`Migrations: ${n} tests passed`);
