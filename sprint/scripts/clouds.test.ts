import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { detectClouds, obsidianVaults } from '../server/drive';

const dir = mkdtempSync(join(tmpdir(), 'sprint-clouds-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const home = (name: string, folders: string[]) => {
  const root = join(dir, name);
  for (const f of ['', ...folders]) mkdirSync(join(root, f), { recursive: true });
  return root;
};

test('the folders of the cloud services present are found, each once', () => {
  const mac = home('mac', ['Library/CloudStorage/OneDrive-Personal', 'Dropbox', 'Library/Mobile Documents/com~apple~CloudDocs']);
  symlinkSync(join(mac, 'Library/CloudStorage/OneDrive-Personal'), join(mac, 'OneDrive'));
  assert.deepEqual(detectClouds(mac, 'darwin').map((c) => [c.id, c.name]), [['onedrive', 'OneDrive'], ['dropbox', 'Dropbox'], ['icloud', 'iCloud Drive']]);

  const win = home('win', ['OneDrive', 'OneDrive - UCLouvain', 'iCloudDrive']);
  assert.deepEqual(detectClouds(win, 'win32').map((c) => c.name), ['OneDrive', 'OneDrive - UCLouvain', 'iCloud Drive']);
  assert.deepEqual(detectClouds(home('none', ['Documents']), 'linux'), []);
});

test('the vaults Obsidian knows are offered when they are still there', () => {
  const root = home('obs', ['.config/obsidian', 'Notes/Cours', 'Autre']);
  writeFileSync(join(root, '.config/obsidian/obsidian.json'), JSON.stringify({ vaults: { a: { path: join(root, 'Notes/Cours'), ts: 1 }, b: { path: join(root, 'Parti'), ts: 2 } } }));
  assert.deepEqual(obsidianVaults(root, 'linux'), [{ name: 'Cours', path: join(root, 'Notes/Cours') }]);
  writeFileSync(join(root, '.config/obsidian/obsidian.json'), 'not json');
  assert.deepEqual(obsidianVaults(root, 'linux'), []);
});
