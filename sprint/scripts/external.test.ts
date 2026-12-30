import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { createFetcher, type Got, transcript } from '../server/external';

interface Answer { status?: number; type?: string; body?: string | Uint8Array; location?: string; filename?: string }

/** A small web: nothing leaves the computer. */
function web(site: Record<string, Answer>) {
  const asked: string[] = [], streamed: string[] = [];
  const fetch = createFetcher(async (url) => {
    asked.push(url);
    const a = site[url];
    const status = a ? (a.status ?? (a.location ? 302 : 200)) : 404;
    const headers: Record<string, string> = { 'content-type': a?.type ?? 'application/pdf' };
    if (a?.location) headers.location = a.location;
    if (a?.filename) headers['content-disposition'] = `attachment; filename="${a.filename}"`;
    return { status, headers, body: async () => Buffer.from(a?.body ?? url), text: async () => String(a?.body ?? '') };
  }, async (url) => [{ name: 'talk.txt', bytes: Buffer.from(url) }], async (url) => (streamed.push(url), { path: `disk:${url}` }));
  return { asked, streamed, fetch };
}
const names = (got: Got) => (Array.isArray(got) ? got.map((f) => f.name).sort() : got);
const repo = () =>
  zipSync(Object.fromEntries(['README.md', 'LICENSE', 'requirements.txt', 'CMakeLists.txt', 'slides/one.pdf', 'slides/code.c', '.github/x.md', 'practicals/01/README.md', 'practicals/01/nb.ipynb'].map((p) => [`cours-abc/${p}`, strToU8(p)])));

test('a repository gives its documents, without code or technical files', async () => {
  const w = web({ 'https://codeload.github.com/prof/cours/zip/HEAD': { type: 'application/zip', body: repo() } });
  assert.deepEqual(names(await w.fetch('https://github.com/prof/cours')), ['README.md', 'practicals-01-README.md', 'practicals-01-nb.ipynb', 'slides-one.pdf']);
});

test('a folder of a repository gives only what is in it', async () => {
  const w = web({ 'https://codeload.github.com/prof/cours/zip/main': { type: 'application/zip', body: repo() } });
  assert.deepEqual(names(await w.fetch('https://github.com/prof/cours/tree/main/slides')), ['slides-one.pdf']);
});

test('one file of a repository is taken alone', async () => {
  const w = web({ 'https://raw.githubusercontent.com/prof/cours/main/slides/one.pdf': {} });
  assert.deepEqual(names(await w.fetch('https://github.com/prof/cours/blob/main/slides/one.pdf')), ['one.pdf']);
});

test('a Colab notebook is taken from Drive', async () => {
  const id = '1rHoeNyAglZRrE4NTGiaOKVfuprHYjLtI';
  const w = web({ [`https://drive.google.com/uc?export=download&id=${id}`]: { type: 'application/octet-stream' } });
  assert.deepEqual(names(await w.fetch(`https://colab.research.google.com/drive/${id}?usp=sharing`)), ['1rHoeNyA.ipynb']);
});

test('an arXiv page gives the paper itself', async () => {
  const w = web({ 'https://arxiv.org/pdf/2101.00001': {} });
  assert.deepEqual(names(await w.fetch('https://arxiv.org/abs/2101.00001')), ['arxiv-2101.00001.pdf']);
});

test('the PDF a paper page announces is taken', async () => {
  const w = web({
    'https://pub.example/paper/7': { type: 'text/html', body: '<meta name="citation_pdf_url" content="/dl/7?x=1&amp;y=2"><a href="a.pdf">a</a><a href="b.pdf">b</a>' },
    'https://pub.example/dl/7?x=1&y=2': { filename: 'seven.pdf' },
  });
  assert.deepEqual(names(await w.fetch('https://pub.example/paper/7')), ['seven.pdf']);
});

test('a Moodle link to a repository gives the repository', async () => {
  const w = web({
    'https://moodle.example/mod/url/view.php?id=1': { location: 'https://github.com/prof/cours' },
    'https://codeload.github.com/prof/cours/zip/HEAD': { type: 'application/zip', body: repo() },
  });
  assert.equal((names(await w.fetch('https://moodle.example/mod/url/view.php?id=1')) as string[]).length, 4);
});

test('a Moodle link shown in a page is followed', async () => {
  const w = web({
    'https://moodle.example/mod/url/view.php?id=2': { type: 'text/html', body: '<div class="urlworkaround">Click <a href="https://x.example/s.pdf">here</a></div>' },
    'https://x.example/s.pdf': {},
  });
  assert.deepEqual(names(await w.fetch('https://moodle.example/mod/url/view.php?id=2')), ['s.pdf']);
});

test('a redirection to the home network is refused', async () => {
  const w = web({ 'https://evil.example/a.pdf': { location: 'https://192.168.1.1/a.pdf' } });
  assert.equal(await w.fetch('https://evil.example/a.pdf'), null);
  assert.deepEqual(w.asked, ['https://evil.example/a.pdf']);
});

test('a page that does not exist is dead, a closed one is only not taken', async () => {
  const w = web({ 'https://x.example/closed': { status: 403 } });
  assert.equal(await w.fetch('https://x.example/gone'), 'dead');
  assert.equal(await w.fetch('https://x.example/closed'), null);
});

test('a video link gives its transcript', async () => {
  const w = web({ 'https://moodle.example/mod/url/view.php?id=3': { location: 'https://youtu.be/abc123' } });
  assert.deepEqual(names(await w.fetch('https://moodle.example/mod/url/view.php?id=3')), ['talk.txt']);
  assert.deepEqual(w.asked, ['https://moodle.example/mod/url/view.php?id=3']);
});

test('the transcript of a video is kept with its times', async () => {
  const clicked: string[] = [];
  const spot = (name: string) => ({ click: async () => void clicked.push(name), first() { return this; }, last() { return this; } });
  const page = {
    goto: async () => {},
    waitForTimeout: async () => {},
    waitForSelector: async () => {},
    getByText: () => spot('cookies'),
    locator: (s: string) => spot(s),
    title: async () => 'A talk - YouTube',
    evaluate: async () => [{ time: '0:07', text: 'hello' }, { time: '1:02:03', text: 'bye' }],
  };
  const got = await transcript(page as never, 'https://youtu.be/abc');
  assert.ok(Array.isArray(got));
  assert.equal(got[0].name, 'A talk.txt');
  assert.equal((got[0] as { bytes: Buffer }).bytes.toString(), 'A talk\nhttps://youtu.be/abc\n\n[00:00:07] hello\n[01:02:03] bye');
  assert.equal(clicked.length, 3);
  // The page holds a second, hidden button before the one a student sees
  assert.match(clicked[2], /button:visible$/);
});

test('an old http address is asked over https', async () => {
  const w = web({ 'https://x.example/old.pdf': {} });
  assert.deepEqual(names(await w.fetch('http://x.example/old.pdf')), ['old.pdf']);
});

test('a site that no longer exists is dead', async () => {
  const fetch = createFetcher(async () => { throw new Error('apiRequestContext.get: getaddrinfo ENOTFOUND gone.example'); }, async () => null, async () => null);
  assert.equal(await fetch('https://gone.example/a.pdf'), 'dead');
});

const SP = 'https://u-my.sharepoint.example.sharepoint.com';
const share = `${SP}/:f:/g/personal/prof/AbC?e=1`;
const api = (path: string, what: string) => `${SP}/personal/prof/_api/web/GetFolderByServerRelativePath(decodedurl=@u)/${what}?@u='${encodeURIComponent(path)}'`;
const list = (items: { Name: string; ServerRelativeUrl: string }[]) => ({ type: 'application/json', body: JSON.stringify({ value: items }) });
const item = (path: string) => ({ Name: path.split('/').pop()!, ServerRelativeUrl: path });
const dl = (path: string) => `${SP}/personal/prof/_layouts/15/download.aspx?SourceUrl=${encodeURIComponent(path)}`;
const lands = (path: string) => ({ [share]: { location: `${SP}/personal/prof/_layouts/15/onedrive.aspx?id=${encodeURIComponent(path)}` }, [`${SP}/personal/prof/_layouts/15/onedrive.aspx?id=${encodeURIComponent(path)}`]: { type: 'text/html' } });

test('a shared SharePoint folder gives its documents, subfolders included', async () => {
  const dir = '/personal/prof/Documents/Cours';
  const w = web({
    ...lands(dir),
    [api(dir, 'Files')]: list([item(`${dir}/1.pptx`), item(`${dir}/run.sh`)]),
    [api(dir, 'Folders')]: list([item(`${dir}/TP`)]),
    [api(`${dir}/TP`, 'Files')]: list([item(`${dir}/TP/tp.pdf`)]),
    [api(`${dir}/TP`, 'Folders')]: list([]),
  });
  const got = await w.fetch(share);
  assert.deepEqual(names(got), ['TP-tp.pdf', '1.pptx'].sort());
  assert.deepEqual(w.streamed.sort(), [dl(`${dir}/1.pptx`), dl(`${dir}/TP/tp.pdf`)].sort());
});

test('a recording behind a sharing link is written to disk, not held in memory', async () => {
  const path = '/personal/prof/Documents/Enregistrements/Lecture 1.mp4';
  const w = web(lands(path));
  assert.deepEqual(await w.fetch(share), [{ name: 'Lecture 1.mp4', path: `disk:${dl(path)}` }]);
});

test('SharePoint says whether to sign in or to ask for access', async () => {
  const need = async (answer: Answer) => (await web({ [share]: answer }).fetch(share)) as { need: string; site: string };
  assert.deepEqual(await need({ status: 403 }), { need: 'signin', site: new URL(SP).hostname });
  assert.equal((await need({ location: 'https://login.microsoftonline.com/x' })).need, 'signin');
  assert.equal((await need({ location: `${SP}/personal/prof/_layouts/15/AccessDenied.aspx?Source=x` })).need, 'access');
});

test('a GitLab project gives its documents, or asks to sign in', async () => {
  const project = 'https://gitlab.example/group/sub/course';
  const open = web({ [`${project}/-/archive/HEAD/course-HEAD.zip`]: { type: 'application/zip', body: repo() } });
  assert.equal((names(await open.fetch(project)) as string[]).length, 4);
  const closed = web({ [`${project}/-/archive/HEAD/course-HEAD.zip`]: { location: 'https://gitlab.example/users/sign_in' } });
  assert.deepEqual(await closed.fetch(project), { need: 'signin', site: 'gitlab.example' });
});
