import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { findPages, followed, mirrorPage, readPage } from '../server/notion-pages';

const dir = mkdtempSync(join(tmpdir(), 'sprint-pages-'));
after(() => rmSync(dir, { recursive: true, force: true }));

/** The shape `notion-fetch` answered with on a real account. */
const answer = (title: string, content: string) =>
  JSON.stringify({ metadata: { type: 'page' }, title, url: 'https://app.notion.com/p/x', text: `Here is the result of "fetch" …\n<page url="x">\n<ancestor-path></ancestor-path>\n<properties>\n{"title":"${title}"}\n</properties>\n<content>\n${content}\n</content>\n</page>` });
const SUB = '447e3f36e79380048f83ee3476789e49';
const pages: Record<string, string> = {
  root: answer('Essai', `oui\n\n# Titre\n\n<p />\n\n- 1\n\n$$\nx = 1\n$$\n\n<page url="https://app.notion.com/p/${SUB}">\nSous page\n</page>`),
  [SUB]: answer('Sous page', 'dedans'),
};
let offline = false;
const call = async (name: string, args: Record<string, unknown>) => {
  if (offline) throw new Error('hors ligne');
  if (name === 'notion-fetch') return pages[String(args.id)];
  return JSON.stringify({ results: [{ id: 'root', title: 'Essai', type: 'page' }, { id: 'u', title: 'Quelqu’un', type: 'user' }], type: 'workspace_search' });
};

test('a page is read as Markdown, its subpages apart', () => {
  const page = readPage(pages.root);
  assert.equal(page.title, 'Essai');
  assert.equal(page.markdown, 'oui\n\n# Titre\n\n- 1\n\n$$\nx = 1\n$$\n\nSous page');
  assert.deepEqual(page.children, [SUB]);
});

test('search gives pages only', async () => {
  assert.deepEqual(await findPages(call, 'Essai'), [{ id: 'root', title: 'Essai' }]);
  assert.deepEqual(await findPages(call, '  '), []);
});

test('a followed page is written with its subpages, and only what changed is touched', async () => {
  const to = join(dir, 'root');
  await mirrorPage(call, 'root', to);
  assert.deepEqual(readdirSync(to).sort(), ['Essai.md', 'Sous page.md']);
  assert.match(readFileSync(join(to, 'Essai.md'), 'utf8'), /^# Essai\n\noui\n/);

  utimesSync(join(to, 'Essai.md'), 1000, 1000);
  pages[SUB] = answer('Sous page', 'dedans, et plus');
  await mirrorPage(call, 'root', to);
  assert.equal(statSync(join(to, 'Essai.md')).mtimeMs, 1_000_000);
  assert.match(readFileSync(join(to, 'Sous page.md'), 'utf8'), /et plus/);

  offline = true;
  await assert.rejects(mirrorPage(call, 'root', to), /hors ligne/);
  assert.deepEqual(readdirSync(to).sort(), ['Essai.md', 'Sous page.md']);

  offline = false;
  pages.root = answer('Essai', 'seule');
  await mirrorPage(call, 'root', to);
  assert.deepEqual(readdirSync(to), ['Essai.md']);
});

test('the followed pages are told from the folders', () => {
  assert.equal(followed('notion:abc-123/Essai'), 'abc-123');
  assert.equal(followed('notion:../x/Essai'), null);
  assert.equal(followed('Cours/notion:abc'), null);
  assert.equal(followed('/home/x/Cours'), null);
});
