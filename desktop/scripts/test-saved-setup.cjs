const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mustAskToKeep, freshFolder } = require('../saved-setup.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kibo-saved-'));
try {
  const workspacePath = path.join(root, 'Kibo');
  fs.mkdirSync(workspacePath);

  // Left by an older version: ask once.
  assert.strictEqual(mustAskToKeep({ workspacePath }), true);
  // Already answered, or set up by this version.
  assert.strictEqual(mustAskToKeep({ workspacePath, saveConfirmed: true }), false);
  // Nothing to keep: first launch, or the folder is gone.
  assert.strictEqual(mustAskToKeep({}), false);
  assert.strictEqual(mustAskToKeep({ workspacePath: path.join(root, 'gone') }), false);

  // Starting over never lands in an existing folder.
  assert.strictEqual(freshFolder(path.join(root, 'New')), path.join(root, 'New'));
  assert.strictEqual(freshFolder(workspacePath), `${workspacePath} 2`);
  fs.mkdirSync(`${workspacePath} 2`);
  assert.strictEqual(freshFolder(workspacePath), `${workspacePath} 3`);
  console.log('saved-setup: OK');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
