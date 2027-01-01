const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('../package.json');

// GitHub renames files with spaces, and the installed application then asks for a file that is not there.
test('the released files keep their names from one version to the next', () => {
  assert.equal(build.nsis.artifactName, 'Tiwi-Setup.${ext}');
  assert.equal(build.dmg.artifactName, 'Tiwi.${ext}');
  assert.equal(build.appImage.artifactName, 'Tiwi.${ext}');
  // One archive per processor, for the updates of installed Macs
  assert.equal(build.mac.artifactName, 'Tiwi-${arch}-mac.${ext}');
});

// Safari does not tell the processor, so the page offers one file for every Mac.
test('one disk image serves both kinds of Mac', () => {
  const arch = Object.fromEntries(build.mac.target.map((t) => [t.target, t.arch]));
  assert.deepEqual(arch, { dmg: ['universal'], zip: ['arm64', 'x64'] });
});
