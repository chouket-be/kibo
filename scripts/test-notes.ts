import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { assemble, refusal } from './notes.mjs';

const note = (fr: string, en: string, page?: string) => JSON.stringify({ fr, en, page });

test('a pull request that changes the application needs a note', () => {
  const ok = () => note('Nouveau bouton.', 'New button.');
  assert.match(refusal('M\tsrc/App.tsx\n', ok), /notes\//);
  assert.match(refusal('D\tsprint/server/api.ts\nD\tnotes/old.json\n', ok), /notes\//);
  assert.equal(refusal('M\tsrc/App.tsx\nA\tnotes/button.json\n', ok), '');
  assert.equal(refusal('M\tdocs/deployment.md\nM\tdesktop/scripts/test-image.mjs\nM\tdesktop/package-lock.json\nM\tscripts/release.sh\n', ok), '');
  assert.equal(refusal('M\tdesktop/main.cjs\nA\tnotes/internal.json\n', () => '{"none":"nothing a student sees"}'), '');
  // « j’ai » is a French word, not a mention of what Tiwi never names
  assert.equal(refusal('M\tsrc/App.tsx\nA\tnotes/word.json\n', () => note('Le bouton « J’ai fini » revient.', 'The button is back.')), '');
  for (const bad of ['nope', '{"fr":"Seul"}', note('x'.repeat(121), 'ok'), note('Ton agent écrit.', 'ok'), note('ok', 'ok', 'Avec l’IA.')]) {
    assert.notEqual(refusal('M\tsrc/App.tsx\nA\tnotes/bad.json\n', () => bad), '', bad);
  }
});

test('waiting notes become the section and the update summary of a version', () => {
  const root = mkdtempSync(join(tmpdir(), 'tiwi-notes-'));
  try {
    mkdirSync(join(root, 'notes'));
    mkdirSync(join(root, 'landing/updates'), { recursive: true });
    writeFileSync(join(root, 'landing/nouveautes.html'), '<main>\n      <section id="v1.0.0">\n        <h2>Version 1.0.0</h2>\n        <ul>\n          <li>Avant.</li>\n        </ul>\n      </section>\n</main>\n');
    const add = (name: string, text: string) => writeFileSync(join(root, `notes/${name}.json`), text);
    const page = () => readFileSync(join(root, 'landing/nouveautes.html'), 'utf8');
    const summary = (version: string) => JSON.parse(readFileSync(join(root, `landing/updates/${version}.json`), 'utf8'));

    add('a', note('Un.', 'One.', 'Une phrase plus longue : a < b & c.'));
    add('b', note('Deux.', 'Two.'));
    add('c', '{"none":"refactoring"}');
    assemble(root, 'v1.1.0');
    assert.match(page(), /id="v1\.1\.0">[\s\S]*a &lt; b &amp; c\.<\/li>\s*<li>Deux\.<\/li>[\s\S]*id="v1\.0\.0"/);
    assert.deepEqual(summary('v1.1.0'), { fr: ['Un.', 'Deux.'], en: ['One.', 'Two.'] });
    assert.deepEqual(readdirSync(join(root, 'notes')), []);

    // A pull request merged after the notes were gathered joins the same version
    add('d', note('Trois.', 'Three.'));
    assemble(root, 'v1.1.0');
    assert.equal(page().match(/id="v1\.1\.0"/g)?.length, 1);
    assert.match(page(), /Deux\.<\/li>\s*<li>Trois\.<\/li>\s*<\/ul>[\s\S]*id="v1\.0\.0"/);
    assert.deepEqual(summary('v1.1.0').fr, ['Un.', 'Deux.']);

    // The update window wants two lines at least
    add('e', note('Seul.', 'Alone.'));
    assemble(root, 'v1.2.0');
    assert.equal(summary('v1.2.0').fr.length, 2);
    assert.equal(summary('v1.2.0').en[0], 'Alone.');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
