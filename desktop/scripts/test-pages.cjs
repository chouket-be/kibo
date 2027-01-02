/** Every file a desktop page asks for is there once packaged: a deleted stylesheet left a page with a giant icon. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const desktop = path.resolve(__dirname, '..');

test('the local files of the desktop pages exist and are packaged', async (t) => {
  const { copyTiwiPackage } = await import('../../scripts/tiwi-package.mjs');
  const staged = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-pages-'));
  t.after(() => fs.rmSync(staged, { recursive: true, force: true }));
  copyTiwiPackage(staged, ['t-pupitre.svg', 't-pupitre-dark.svg', 'tiwi-bookmark.svg', 'sprites-inline.js']);
  const packaged = require('../package.json').build.files;

  const missing = [];
  for (const page of fs.readdirSync(desktop).filter((name) => name.endsWith('.html'))) {
    for (const [, ref] of fs.readFileSync(path.join(desktop, page), 'utf8').matchAll(/(?:href|src)="\.\/([^"]+)"/g)) {
      const tiwi = ref.match(/^resources\/tiwi\/(.+)$/);
      const there = tiwi ? fs.existsSync(path.join(staged, tiwi[1])) : packaged.includes(ref) && fs.existsSync(path.join(desktop, ref));
      if (!there) missing.push(`${page}: ${ref}`);
    }
  }
  assert.deepEqual(missing, []);
});
