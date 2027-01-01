import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createNotebook } from '../server/notebook';
import { createStore } from '../server/store';

const dir = mkdtempSync(join(tmpdir(), 'sprint-notebook-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const PNG = [0x89, 0x50, 0x4e, 0x47];

/** A notebook whose "PDF" is its pages separated by commas: each page renders to a picture of its words. */
function setup(name: string) {
  const root = join(dir, name), folder = join(root, 'drive/GoodNotes/Notes');
  mkdirSync(folder, { recursive: true });
  const store = createStore(join(root, 'data'));
  let tick = Date.now() - 100_000;
  const write = (content: string, at = (tick += 1000), file = 'Tiwi.pdf') => {
    writeFileSync(join(folder, file), content);
    utimesSync(join(folder, file), at / 1000, at / 1000);
  };
  const render = async (path: string) => {
    const { readFileSync } = await import('node:fs');
    const text = readFileSync(path, 'utf8');
    if (text.endsWith('…')) throw new Error('not finished');
    const all = text.split(',').map((page) => Buffer.from([...PNG, ...Buffer.from(page)]));
    return { first: Math.max(0, all.length - 3), pages: all.slice(-3) };
  };
  const notebook = createNotebook(store, { roots: () => [join(root, 'drive')], rclone: join(root, 'no-rclone'), render });
  const words = (ids: string[]) => ids.map((id) => store.image(id)!.bytes.subarray(4).toString());
  return { root, store, write, notebook, words };
}

test('only what is new arrives, and a page written further takes the place of its earlier picture', async () => {
  const { write, notebook, words } = setup('flow');
  assert.equal((await notebook.pull(Date.now())).state, 'missing');
  write('old one,old two');
  const since = Date.now();
  let got = await notebook.pull(since);
  assert.equal(got.state, 'found');
  assert.deepEqual(got.pages, [], 'what was written before is not an answer');

  const { readdirSync } = await import('node:fs');
  write('old one,old two,my answer');
  got = await notebook.pull(since);
  assert.deepEqual(words(got.pages), ['my answer']);
  assert.deepEqual(readdirSync(join(dir, 'flow/drive/GoodNotes/Notes')), ['Tiwi.pdf'], 'nothing is written beside the notebook');
  const first = got.pages[0];

  write('old one,old two,my answer and more');
  got = await notebook.pull(since);
  assert.deepEqual(words(got.pages), ['my answer and more']);
  assert.equal(got.replaced[first], got.pages[0]);

  assert.deepEqual((await notebook.pull(Date.now() + 1000)).pages, [], 'a later question does not get it again');
});

test('a long notebook: the pages looked at move on, a page written further is still recognised', async () => {
  const { write, notebook, words } = setup('long');
  const since = Date.now();
  write('a,b,c,d', since - 5000);
  await notebook.pull(since);
  write('a,b,c,d,e', since + 1000);
  const first = (await notebook.pull(since)).pages[0];
  write('a,b,c,d,e more,f', since + 2000);
  const got = await notebook.pull(since);
  assert.deepEqual(words(got.pages).sort(), ['e more', 'f']);
  assert.ok(got.replaced[first], 'the earlier picture of the page is gone');
});

test('the first look takes the last page only when it was just written', async () => {
  const { write, notebook, words } = setup('first');
  const since = Date.now();
  write('earlier,just now', since + 1000);
  assert.deepEqual(words((await notebook.pull(since)).pages), ['just now']);
});

test('a file still being copied is taken at the next look', async () => {
  const { write, notebook, words } = setup('partial');
  const since = Date.now();
  write('a', since - 5000);
  await notebook.pull(since);
  write('a,b…', since + 1000);
  assert.deepEqual((await notebook.pull(since)).pages, []);
  write('a,b', since + 2000);
  assert.deepEqual(words((await notebook.pull(since)).pages), ['b']);
});

test('without a folder of a service, an rclone remote is looked at', async () => {
  const { root, store } = setup('remote');
  const source = join(root, 'cloud.pdf');
  writeFileSync(source, 'from the cloud');
  const binary = join(root, 'rclone');
  writeFileSync(binary, `#!/bin/sh
case "$1" in
  listremotes) echo "gdrive:" ;;
  lsjson) case "$*" in *gdrive:GoodNotes*) echo '[{"Path":"Tiwi.pdf","Size":14,"ModTime":"2099-01-01T00:00:00Z"}]' ;; *) exit 3 ;; esac ;;
  copyto) cp "${source}" "$3" ;;
esac
`);
  chmodSync(binary, 0o755);
  const notebook = createNotebook(store, { roots: () => [], rclone: binary, render: async (path) => ({ first: 0, pages: [Buffer.from([...PNG, ...(await import('node:fs')).readFileSync(path)])] }) });
  const got = await notebook.pull(Date.now());
  assert.equal(got.state, 'found');
  assert.equal(got.pages.length, 1);
});
