const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mustAskToKeep, freshFolder, startScreen, afterReset, setAside, profilePath } = require('../saved-setup.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-saved-'));
try {
  {
    const current = path.join(root, 'Tiwi');
    const previous = path.join(root, 'Kibo');
    assert.strictEqual(profilePath(root, current), current);

    // Keep absolute exam paths and the Chromium profile at the old location.
    const exam = path.join(previous, 'exam');
    fs.mkdirSync(exam, { recursive: true });
    fs.writeFileSync(path.join(exam, 'settings.json'), JSON.stringify({ folder: exam }));
    fs.mkdirSync(current);
    const chosen = profilePath(root, current);
    assert.strictEqual(chosen, previous);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(chosen, 'exam', 'settings.json'), 'utf8')).folder, exam);

    const packageNamed = path.join(root, 'kibo-desktop');
    fs.mkdirSync(packageNamed);
    fs.writeFileSync(path.join(packageNamed, 'config.json'), '{"serverPort":47321}');
    assert.strictEqual(profilePath(root, current), packageNamed);

    // An existing Tiwi setup wins over an older installation.
    fs.writeFileSync(path.join(current, 'config.json'), '{}');
    assert.strictEqual(profilePath(root, current), current);
  }
  // The one setup is offered until it is done; a study folder of an earlier version still opens the app.
  {
    const made = fs.mkdtempSync(path.join(root, 'made-'));
    assert.strictEqual(startScreen({}), 'setup');
    assert.strictEqual(startScreen({ workspacePath: made, saveConfirmed: true, setupPending: true }), 'setup');
    assert.strictEqual(startScreen({ workspacePath: made, saveConfirmed: true }), 'app');
    // Left by an older version, without a word from the student: asked once
    assert.strictEqual(startScreen({ workspacePath: made }), 'ask');
    // Left on the former exam mode: the setup takes over, and goes straight on when it was finished
    assert.strictEqual(startScreen({ mode: 'exam' }), 'setup');
    // Their courses were already set up: straight to Tiwi, never to a setup they finished
    assert.strictEqual(startScreen({ mode: 'exam' }, true), 'app');
    assert.strictEqual(startScreen({ setupPending: true }, true), 'app');
    // No exam to prepare: the app, even without a study folder
    assert.strictEqual(startScreen({ mode: 'app' }), 'app');
  }
  // Starting over forgets the setup, and keeps what has nothing to do with it. The port stays:
  // the progress the window remembers is tied to the address.
  assert.deepStrictEqual(
    afterReset({ workspacePath: '/x', mode: 'exam', entryMode: 'blocus', saveConfirmed: true, setupPending: true, lang: 'fr', theme: 'dark', serverPort: 5173 }),
    { lang: 'fr', theme: 'dark', serverPort: 5173 }
  );
  // Data put aside is renamed, never erased, even twice.
  {
    const exam = path.join(root, 'exam');
    for (const n of [1, 2]) {
      fs.mkdirSync(exam);
      fs.writeFileSync(path.join(exam, 'settings.json'), String(n));
      setAside(exam);
      assert.ok(!fs.existsSync(exam));
    }
    assert.strictEqual(fs.readFileSync(path.join(root, 'exam.ancien', 'settings.json'), 'utf8'), '1');
    assert.strictEqual(fs.readFileSync(path.join(root, 'exam.ancien 2', 'settings.json'), 'utf8'), '2');
    setAside(exam); // nothing there
  }
  const workspacePath = path.join(root, 'Tiwi workspace');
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
