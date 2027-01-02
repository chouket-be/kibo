/** Every file a desktop page asks for is there once packaged: a deleted stylesheet left a page with a giant icon. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const desktop = path.resolve(__dirname, '..');

test('the local files of the desktop pages exist and are packaged', async (t) => {
  const { copyTiwiPackage, DESKTOP_ART } = await import('../../scripts/tiwi-package.mjs');
  const staged = fs.mkdtempSync(path.join(os.tmpdir(), 'tiwi-pages-'));
  t.after(() => fs.rmSync(staged, { recursive: true, force: true }));
  copyTiwiPackage(staged, DESKTOP_ART);
  const packaged = require('../package.json').build.files;

  const missing = packaged.includes('resources/tiwi/**/*') ? [] : ['package.json: resources/tiwi/**/*'];
  for (const page of fs.readdirSync(desktop).filter((name) => name.endsWith('.html'))) {
    if (!packaged.includes(page)) missing.push(`package.json: ${page}`);
    // Every local reference, with or without « ./ »; not anchors, nor addresses with a scheme
    for (const [, found] of fs.readFileSync(path.join(desktop, page), 'utf8').matchAll(/\s(?:href|src)="(?![a-z]+:|#)([^"#]+)/g)) {
      const ref = found.replace(/^\.\//, '');
      const tiwi = ref.match(/^resources\/tiwi\/(.+)$/);
      const there = tiwi ? fs.existsSync(path.join(staged, tiwi[1])) : packaged.includes(ref) && fs.existsSync(path.join(desktop, ref));
      if (!there) missing.push(`${page}: ${ref}`);
    }
  }
  assert.deepEqual(missing, []);
});
