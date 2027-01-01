// What a student saved with an earlier version must open unchanged. One file per released version in
// fixtures/: add the next one, never edit an old one. An intended conversion is written here, field by field.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { chooseCatalog } from '../src/store/catalog';
import { loadState } from '../src/store/state';
import { readBackup } from '../src/store/profile';
import { validateImportJson } from '../src/utils/importValidation';

const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, text: string) => void store.set(key, text) },
});

let n = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    n++;
  } catch (err) {
    console.error('FAIL', name, (err as Error).message);
    process.exitCode = 1;
  }
};

const folder = new URL('./fixtures/', import.meta.url);
const files = readdirSync(folder).filter((name) => /^saved-.*\.json$/.test(name));
assert.ok(files.length, 'No saved data to check');

for (const file of files) {
  const { state, catalog } = JSON.parse(readFileSync(new URL(file, folder), 'utf8'));

  test(`${file}: progress`, () => {
    store.set(catalog.term.storageKey, JSON.stringify(state));
    const kept = loadState(catalog.term.storageKey) as unknown as Record<string, unknown>;
    for (const [field, value] of Object.entries(state)) assert.deepEqual(kept[field], value, field);
  });

  test(`${file}: the data is what Tiwi accepts`, () => {
    const checked = validateImportJson(JSON.stringify({ kind: 'term-bundle', term: catalog.term, courses: catalog.courses }));
    assert.deepEqual(checked.ok ? [] : checked.errors, []);
    const backup = readBackup(JSON.stringify({ ...state, catalog }));
    assert.ok(backup.ok);
    assert.equal(backup.backup.catalog?.storageKey, catalog.term.storageKey);
    for (const [field, value] of Object.entries(state)) {
      assert.deepEqual((backup.backup.progress as unknown as Record<string, unknown>)[field], value, field);
    }
  });

  test(`${file}: courses`, () => {
    const desk = chooseCatalog(catalog, null, false);
    assert.equal(desk.isCustom, true);
    assert.deepEqual(desk.courses, catalog.courses);
    for (const [field, value] of Object.entries(catalog.term)) {
      assert.deepEqual((desk.term as unknown as Record<string, unknown>)[field], value, field);
    }
  });
}

test('the themes removed after v2.2.1 become the nearest one', () => {
  for (const [before, after] of [['sepia', 'light'], ['nordic', 'dark']]) {
    store.set('old', JSON.stringify({ theme: before }));
    assert.equal(loadState('old').theme, after);
  }
});

console.log(`Saved data: ${n} tests passed`);
