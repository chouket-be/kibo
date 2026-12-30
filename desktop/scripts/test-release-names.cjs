const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('../package.json');

// GitHub renames a released file whose name has spaces, and the installed application then asks for a file that is not there.
test('the Windows installer keeps its name once released', () => {
  const name = build.nsis.artifactName ?? '${productName} Setup ${version}.${ext}';
  assert.doesNotMatch(name, / /);
});
