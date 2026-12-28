const assert = require('node:assert/strict');
const { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const test = require('node:test');
const { saveBundle, BUNDLE_NAME, PREVIOUS_NAME } = require('../bundle-store.cjs');

const inFolder = (fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'kibo-workspace-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('an import never erases what the agent wrote after the app read the file', () => inFolder((dir) => {
  const file = join(dir, BUNDLE_NAME);
  writeFileSync(file, 'read by the app');
  writeFileSync(file, 'written by the agent');
  assert.deepEqual(saveBundle(dir, 'import', 'read by the app'), { ok: false, reason: 'changed' });
  assert.equal(readFileSync(file, 'utf8'), 'written by the agent');
  assert.deepEqual(saveBundle(dir, 'import', null), { ok: false, reason: 'changed' });
  assert.deepEqual(readdirSync(dir), [BUNDLE_NAME]);
}));

test('a save keeps the replaced version and leaves no temporary file', () => inFolder((dir) => {
  assert.deepEqual(saveBundle(dir, 'one', null), { ok: true });
  assert.deepEqual(saveBundle(dir, 'two', 'one'), { ok: true });
  assert.equal(readFileSync(join(dir, BUNDLE_NAME), 'utf8'), 'two');
  assert.equal(readFileSync(join(dir, PREVIOUS_NAME), 'utf8'), 'one');
  assert.deepEqual(readdirSync(dir).sort(), [BUNDLE_NAME, PREVIOUS_NAME].sort());
}));

test('a byte order mark added by a Windows tool is not taken for a change', () => inFolder((dir) => {
  writeFileSync(join(dir, BUNDLE_NAME), '\uFEFFone');
  assert.deepEqual(saveBundle(dir, 'two', 'one'), { ok: true });
}));
