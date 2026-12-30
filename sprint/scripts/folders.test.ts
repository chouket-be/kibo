import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { localFolder } from '../server/drive';

const home = mkdtempSync(join(tmpdir(), 'sprint-folders-'));
after(() => rmSync(home, { recursive: true, force: true }));

test('only an ordinary folder of the home directory can be given to a course', () => {
  const data = join(home, 'Library/Application Support/Sprint');
  for (const d of ['Cours/Droit', '.ssh', 'Library/Application Support/Sprint/courses']) mkdirSync(join(home, d), { recursive: true });
  symlinkSync(tmpdir(), join(home, 'way-out'));
  symlinkSync(join(home, '.ssh'), join(home, 'keys'));
  assert.doesNotThrow(() => localFolder(join(home, 'Cours/Droit'), data, home));
  // Gone today, on a key left out: it stays chosen
  assert.doesNotThrow(() => localFolder(join(home, 'Cle/Cours'), data, home));
  for (const no of [home, '/', tmpdir(), join(home, '.ssh'), join(home, 'keys'), join(home, 'way-out'), join(home, 'Cours/../..'), data, join(data, 'courses'), join(home, 'Library')])
    assert.throws(() => localFolder(no, data, home), no);
});
