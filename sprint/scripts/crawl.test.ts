import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createScanner } from '../server/browser';
import { type Ask, CoachError } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { moodleLinks } from '../server/links';

const dir = mkdtempSync(join(tmpdir(), 'sprint-crawl-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const M = 'https://moodle.example';
const course = (id: number) => `${M}/course/view.php?id=${id}`;
const link = (href: string, text = href) => ({ href, text, section: '' });

interface Site {
  pages?: Record<string, { title?: string; text?: string; links?: ReturnType<typeof link>[] }>;
  /** Addresses that answer with a file. */
  files?: string[];
  /** Addresses that send the visitor elsewhere. */
  redirects?: Record<string, string>;
  /** A sign-in page that the school's sign-on passes by itself: nothing sends elsewhere afterwards. */
  signOn?: string;
  /** What a page answers when asked for as a file. */
  html?: Record<string, string>;
  /** Addresses that answer « not found ». */
  dead?: string[];
  /** Sites that send the visitor to sign in, until the student does. */
  closed?: Set<string>;
  /** Single documents that stay shut, whatever the student does. */
  locked?: Set<string>;
  /** Sizes announced before a file is asked for. */
  sizes?: Record<string, number>;
  /** Sites a simple visit signs the student into. */
  sso?: string[];
}

/** A Chrome window on a small site: nothing leaves the computer. */
function chrome(site: Site, tabs: string[] = []) {
  const opened: string[] = [];
  const asked: string[] = [];
  /** The files whose content was loaded in memory. */
  const loaded: string[] = [];
  /** Everything that happened, in order, and how many pages were loading at once. */
  const log: string[] = [];
  const load = { now: 0, most: 0 };
  let connected = true;
  const cookies: string[] = [];
  const context = {
    cookies: async () => [...cookies],
    addCookies: async (more: string[]) => void cookies.push(...more),
    storageState: async () => ({ cookies: ['session'], origins: [] }),
    pages: () => tabs.map((u) => ({ url: () => u })),
    request: {
      async head(url: string) {
        const size = site.sizes?.[url];
        return {
          status: () => (size ? 200 : 405),
          headers: (): Record<string, string> => (size ? { 'content-type': 'video/mp4', 'content-length': String(size) } : {}),
        };
      },
      async get(url: string) {
        if (site.closed?.has(new URL(url).hostname) || site.locked?.has(url)) {
          asked.push(url);
          return { status: () => 302, headers: (): Record<string, string> => ({ location: url.includes('sharepoint.com') ? 'https://login.microsoftonline.com/x' : `https://${new URL(url).hostname}/users/sign_in` }), text: async () => '', body: async () => Buffer.from('') };
        }
        const moved = site.redirects?.[url];
        if (moved) {
          asked.push(url);
          return { status: () => 302, headers: (): Record<string, string> => ({ location: moved }), text: async () => '', body: async () => Buffer.from('') };
        }
        const end = url;
        const isFile = !!site.files?.includes(end);
        const gone = !!site.dead?.includes(end);
        asked.push(url);
        log.push(`get ${url}`);
        return {
          status: () => (gone ? 404 : 200),
          headers: (): Record<string, string> => (isFile ? { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${new URL(end).pathname.split('/').pop()}"` } : { 'content-type': 'text/html' }),
          text: async () => site.html?.[end] ?? '',
          body: async () => (loaded.push(end), Buffer.from(end)),
        };
      },
    },
    async newPage() {
      let at = 'about:blank';
      return {
        async goto(url: string) {
          opened.push(url);
          load.most = Math.max(load.most, ++load.now);
          await new Promise((r) => setTimeout(r, 5));
          load.now--;
          log.push(`page ${url}`);
          if (url === site.signOn) site.redirects = {};
          at = site.redirects?.[url] ?? url;
          // A visit ends where the redirections lead
          if (site.sso?.includes(new URL(at).hostname)) site.closed?.delete(new URL(at).hostname);
        },
        waitForURL: async () => {},
        waitForLoadState: async () => {},
        url: () => at,
        waitForTimeout: async () => {},
        evaluate: async () => ({ title: 'p', text: '', links: [], ...site.pages?.[at] }),
        bringToFront: async () => {},
        close: async () => {},
      };
    },
  };
  return {
    opened,
    asked,
    loaded,
    log,
    load,
    get connected() { return connected; },
    reopen() { connected = true; },
    cookies,
    browser: {
      close: async () => { connected = false; },
      contexts: () => [context],
      isConnected: () => connected,
      newBrowserCDPSession: async () => ({ send: async () => { connected = false; } }),
    },
  };
}

let n = 0;
function setup(site: Site, run: (ask: Ask) => Promise<unknown> = async () => ({ files: [], open: [] }), already = false, tabs: string[] = [], invisible = false) {
  const lib = createLibrary(join(dir, `s${++n}`));
  const window = chrome(site, tabs);
  const launched: string[] = [];
  const behind = chrome(site);
  const scanner = createScanner(lib, run, {
    attach: async () => (already ? (window.browser as never) : null),
    launch: async (url) => (launched.push(url), window.reopen(), window.browser as never),
    quiet: async () => ({ context: window.browser.contexts()[0] as never, close: async () => { await window.browser.close(); } }),
    ...(invisible && { hidden: async (state: any) => (behind.cookies.push(...state.cookies), behind.browser as never) }),
  }, {
    every: 5,
    grab: async (_context, url, file) => (writeFileSync(file, url), { path: file }),
  });
  const done = async () => {
    for (let i = 0; i < 200 && scanner.state().stage === 'scanning'; i++) await new Promise((r) => setTimeout(r, 5));
    return scanner.state();
  };
  const names = (id: string) => lib.sources(id).map((s) => s.name).sort();
  return { lib, window, behind, launched, scanner, done, names };
}

test('Moodle documents and pages of the course are recognised without asking Gemini', () => {
  const found = moodleLinks(
    [
      link(`${M}/mod/resource/view.php?id=1`),
      link(`${M}/pluginfile.php/2/mod_folder/content/0/a.pdf`),
      link(`${M}/mod/folder/view.php?id=3`),
      link(`${M}/course/section.php?id=4`),
      link(`${course(7)}&section=2`),
      link(course(8)),
      link(`${M}/mod/page/view.php?id=5`),
      link(`${M}/mod/url/view.php?id=9`),
      link(`${M}/mod/book/view.php?id=10`),
      link('https://elsewhere.example/mod/resource/view.php?id=6'),
    ],
    course(7)
  );
  assert.deepEqual(found.files.map((l) => l.href), [`${M}/mod/resource/view.php?id=1`, `${M}/pluginfile.php/2/mod_folder/content/0/a.pdf`, `${M}/mod/url/view.php?id=9`]);
  assert.deepEqual(found.open.map((l) => l.href), [`${M}/mod/folder/view.php?id=3`, `${M}/course/section.php?id=4`, `${course(7)}&section=2`, `${M}/mod/page/view.php?id=5`, `${M}/mod/book/view.php?id=10`]);
});

test('every document of the course and of its folders is downloaded', async () => {
  const s = setup({
    pages: {
      [course(1)]: { links: [link(`${M}/mod/resource/view.php?id=1`, 'Slides'), link(`${M}/mod/folder/view.php?id=2`, 'TP')] },
      [`${M}/mod/folder/view.php?id=2`]: { links: [link(`${M}/pluginfile.php/9/tp1.pdf`, 'tp1')] },
    },
    redirects: { [`${M}/mod/resource/view.php?id=1`]: `${M}/pluginfile.php/8/slides.pdf` },
    files: [`${M}/pluginfile.php/8/slides.pdf`, `${M}/pluginfile.php/9/tp1.pdf`],
  });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.deepEqual(s.names('c1'), ['slides.pdf', 'tp1.pdf']);
  assert.deepEqual([state.stage, state.courses[0].stage, state.courses[0].added.length], ['done', 'done', 2]);
  assert.equal(s.window.connected, false, 'the window is closed once everything is taken');
});

test('a course page with a single PDF is still read as a page', async () => {
  const s = setup({
    pages: { [course(1)]: { links: [link(`${M}/mod/resource/view.php?id=1`, 'Slides')] } },
    html: { [course(1)]: '<a href="/pluginfile.php/1/syllabus.pdf">x</a>' },
    files: [`${M}/pluginfile.php/1/syllabus.pdf`, `${M}/mod/resource/view.php?id=1`],
  });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.deepEqual(s.window.opened, [course(1)]);
});

test('a lost session is said, and the other courses are still read', async () => {
  const s = setup({
    pages: { [course(2)]: { links: [link(`${M}/pluginfile.php/1/b.pdf`, 'b')] } },
    redirects: { [course(1)]: 'https://idp.example/sso' },
    files: [`${M}/pluginfile.php/1/b.pdf`],
  });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }, { courseId: 'c2', link: course(2) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.deepEqual(state.courses.map((c) => c.stage), ['signin', 'done']);
  assert.deepEqual(s.names('c2'), ['b.pdf']);
  assert.equal(s.window.connected, true, 'the window stays for the student to sign in');
});

test('a Gemini failure loses neither the Moodle documents nor the next course', async () => {
  const s = setup(
    {
      pages: {
        [course(1)]: { links: [link(`${M}/pluginfile.php/1/a.pdf`, 'a'), link(`${M}/local/notes.php?id=1`, 'Notes')] },
        [course(2)]: { links: [link(`${M}/pluginfile.php/1/b.pdf`, 'b')] },
      },
      files: [`${M}/pluginfile.php/1/a.pdf`, `${M}/pluginfile.php/1/b.pdf`],
    },
    async () => { throw new Error('Gemini n’a pas répondu.'); }
  );
  await s.scanner.open([{ courseId: 'c1', link: course(1) }, { courseId: 'c2', link: course(2) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.deepEqual(state.courses.map((c) => c.stage), ['error', 'done']);
  assert.match(state.courses[0].error!, /Gemini/);
  assert.deepEqual(s.names('c1'), ['a.pdf']);
});

test('without an assistant, Moodle documents are taken without an error; with nothing to take, it is said', async () => {
  const s = setup(
    {
      pages: {
        [course(1)]: { links: [link(`${M}/pluginfile.php/1/a.pdf`, 'a'), link(`${M}/local/notes.php?id=1`, 'Notes')] },
        [course(2)]: { links: [link(`${M}/local/notes.php?id=2`, 'Notes')] },
      },
      files: [`${M}/pluginfile.php/1/a.pdf`],
    },
    async () => { throw new CoachError('signin', 'Aucun assistant'); }
  );
  await s.scanner.open([{ courseId: 'c1', link: course(1) }, { courseId: 'c2', link: course(2) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.deepEqual(state.courses.map((c) => [c.stage, c.error]), [['done', undefined], ['error', 'Aucun assistant']]);
  assert.deepEqual(s.names('c1'), ['a.pdf']);
});

test('after an expired login the course is done, and the error is said', async () => {
  const lost = 'La connexion à Claude est perdue. Reconnecte-toi depuis la page Connecteurs.';
  const s = setup(
    {
      pages: { [course(1)]: { links: [link(`${M}/pluginfile.php/1/a.pdf`, 'a'), link(`${M}/local/notes.php?id=1`, 'Notes')] } },
      files: [`${M}/pluginfile.php/1/a.pdf`],
    },
    async () => { throw new CoachError('signin', lost); }
  );
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  assert.deepEqual((await s.done()).courses.map((c) => [c.stage, c.error]), [['done', lost]]);
});

test('a window already open is used again instead of a second one', async () => {
  const s = setup({}, undefined, true);
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  await s.scanner.open([{ courseId: 'c2', link: course(2) }]);
  assert.deepEqual(s.launched, []);
  assert.deepEqual(s.window.opened, [course(1), course(2)]);
});

test('a tab left on the dashboard does not replace the course address', async () => {
  const s = setup({}, undefined, false, [`${M}/my/`]);
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.deepEqual(s.window.opened, [course(1)]);
});

test('a course of several pages asks Gemini once', async () => {
  const asks: string[] = [];
  const s = setup(
    {
      pages: {
        [course(1)]: { links: [link(`${M}/course/section.php?id=1`, 'W1'), link(`${M}/local/a.php`, 'A')] },
        [`${M}/course/section.php?id=1`]: { links: [link(`${M}/local/b.php`, 'B'), link(`${M}/local/a.php`, 'A')] },
      },
    },
    async (ask) => (asks.push(ask.prompt), { files: [], open: [] })
  );
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.equal(asks.length, 1);
  assert.equal(asks[0].match(/local\/a\.php/g)?.length, 1);
  assert.match(asks[0], /local\/b\.php/);
});

test('pages Gemini names are read, and what they add is asked once more', async () => {
  let calls = 0;
  const s = setup(
    {
      pages: {
        [course(1)]: { links: [link(`${M}/local/week.php`, 'Week')] },
        [`${M}/local/week.php`]: { links: [link(`${M}/local/slides.pdf`, 'Slides'), link(`${M}/local/more.php`, 'More')] },
      },
      files: [`${M}/local/slides.pdf`],
    },
    async () => (++calls === 1 ? { files: [], open: [0] } : { files: [{ link: 0, kind: 'slides' }], open: [1] })
  );
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.equal(calls, 2);
  assert.deepEqual(s.names('c1'), ['slides.pdf']);
  assert.ok(!s.window.opened.includes(`${M}/local/more.php`), 'no third round');
});

test('courses are read at the same time', async () => {
  const s = setup({});
  await s.scanner.open([1, 2, 3].map((n) => ({ courseId: `c${n}`, link: course(n) })));
  s.scanner.scan();
  const state = await s.done();
  assert.equal(s.window.load.most, 3);
  assert.deepEqual(state.courses.map((c) => c.stage), ['done', 'done', 'done']);
});

test('a document is taken without waiting for the rest of the course to be read', async () => {
  const sections = [1, 2, 3, 4].map((n) => `${M}/course/section.php?id=${n}`);
  const s = setup({
    pages: {
      [course(1)]: { links: [link(`${M}/pluginfile.php/1/a.pdf`, 'a'), link(sections[0], 'W1')] },
      [sections[0]]: { links: [link(sections[1], 'W2')] },
      [sections[1]]: { links: [link(sections[2], 'W3')] },
    },
    files: [`${M}/pluginfile.php/1/a.pdf`],
  });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.ok(s.window.log.indexOf(`get ${M}/pluginfile.php/1/a.pdf`) < s.window.log.indexOf(`page ${sections[2]}`));
  assert.ok(!s.window.asked.includes(course(1)), 'a Moodle page is not asked for twice');
});

test('a second try only takes what is still missing', async () => {
  const s = setup({
    pages: { [course(1)]: { links: [link(`${M}/pluginfile.php/1/a.pdf`, 'a')] } },
    files: [`${M}/pluginfile.php/1/a.pdf`],
  });
  for (let i = 0; i < 2; i++) {
    await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
    s.scanner.scan();
    await s.done();
  }
  assert.equal(s.window.asked.filter((u) => u.endsWith('a.pdf')).length, 1);
  const [entry] = s.lib.map('c1');
  assert.deepEqual([entry.title, entry.status, entry.site, entry.sourceIds], ['a', 'taken', 'moodle.example', [s.lib.sources('c1')[0].id]]);
});

test('a link that leads nowhere is said to be dead', async () => {
  const gone = `${M}/mod/url/view.php?id=1`;
  const s = setup({ pages: { [course(1)]: { links: [link(gone, 'Old paper')] } }, dead: [gone] });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.deepEqual(state.courses[0].missed, [{ title: 'Old paper', url: gone, dead: true }]);
  assert.equal(s.lib.map('c1')[0].status, 'dead');
  assert.deepEqual(s.lib.links('c1'), []);
});

test('without Gemini, a link whose site is known is still taken', async () => {
  const paper = 'https://arxiv.org/abs/2101.00001';
  const s = setup(
    { pages: { [course(1)]: { links: [link(paper, 'Paper'), link('https://blog.example/x', 'Blog')] } }, files: ['https://arxiv.org/pdf/2101.00001'] },
    async () => { throw new Error('Gemini n’a pas répondu.'); }
  );
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.equal(s.lib.sources('c1').length, 1);
  assert.equal(state.courses[0].stage, 'error');
  assert.ok(!s.window.asked.includes('https://blog.example/x'));
});

test('the map keeps where a link led, to understand a miss', async () => {
  const from = `${M}/mod/url/view.php?id=4`;
  const s = setup({ pages: { [course(1)]: { links: [link(from, 'Slides')] } }, redirects: { [from]: 'https://sp.example/folder' } });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.equal(s.lib.map('c1')[0].at, 'https://sp.example/folder');
});

test('a course of sixty sections is read whole', async () => {
  const sections = Array.from({ length: 60 }, (_, i) => `${M}/course/section.php?id=${i}`);
  const s = setup({ pages: { [course(1)]: { links: sections.map((u) => link(u)) } } });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.equal(s.window.opened.length, 61);
});

const forge = 'https://gitlab.example';
const pdf = (n: string) => `${forge}/g/p/-/raw/main/${n}.pdf`;
const blob = (n: string) => `${forge}/g/p/-/blob/main/${n}.pdf`;
/** Two courses whose documents wait behind the same sign-in. */
function behind() {
  const closed = new Set(['gitlab.example']);
  const locked = new Set<string>();
  const s = setup({
    pages: {
      [course(1)]: { links: [link(`${M}/pluginfile.php/1/a.pdf`, 'a'), link(`${M}/mod/url/view.php?id=1`, 'TP 1')] },
      [course(2)]: { links: [link(`${M}/mod/url/view.php?id=2`, 'TP 2')] },
    },
    redirects: { [`${M}/mod/url/view.php?id=1`]: blob('one'), [`${M}/mod/url/view.php?id=2`]: blob('two') },
    files: [`${M}/pluginfile.php/1/a.pdf`, pdf('one'), pdf('two')],
    closed,
    locked,
  });
  const run = async () => {
    await s.scanner.open([{ courseId: 'c1', link: course(1) }, { courseId: 'c2', link: course(2) }]);
    s.scanner.scan();
    return s.done();
  };
  return { ...s, closed, locked, run };
}
const soon = async (truth: () => boolean) => {
  for (let i = 0; i < 200 && !truth(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(truth());
};

test('a closed site leaves one step for all its documents, and the window stays', async () => {
  const s = behind();
  const state = await s.run();
  assert.deepEqual(state.gestures, [{ site: 'gitlab.example', need: 'signin', count: 2, courses: 2 }]);
  assert.deepEqual(state.courses.map((c) => [c.stage, c.missed.length]), [['done', 0], ['done', 0]]);
  assert.deepEqual(s.names('c1'), ['a.pdf']);
  assert.equal(s.lib.map('c1').find((e) => e.title === 'TP 1')!.status, 'gesture');
  assert.equal(s.window.connected, true);
});

test('a document that stays shut does not keep the others of its site waiting', async () => {
  const s = behind();
  await s.run();
  s.closed.clear();
  s.locked.add(pdf('one'));
  await s.scanner.gesture('gitlab.example', 'done');
  assert.deepEqual(s.names('c2'), ['two.pdf']);
  assert.equal(s.scanner.state().gestures![0].count, 1);
});

test('while the step is open, another document is tried when the first stays shut', async () => {
  const s = behind();
  await s.run();
  s.closed.clear();
  s.locked.add(pdf('one'));
  await s.scanner.gesture('gitlab.example', 'open');
  await soon(() => s.names('c2').length === 1);
});

test('a very large file goes straight to the disk, never through memory', async () => {
  const big = `${M}/pluginfile.php/1/lecture.mp4`;
  const s = setup({ pages: { [course(1)]: { links: [link(big, 'lecture')] } }, files: [big], sizes: { [big]: 500 * 1024 ** 2 } });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.deepEqual(s.names('c1'), ['lecture.mp4']);
  assert.deepEqual(s.window.loaded, []);
});

test('once signed in, every document of the site is taken and the window closes', async () => {
  const s = behind();
  await s.run();
  await s.scanner.gesture('gitlab.example', 'done');
  assert.equal(s.scanner.state().gestures!.length, 1, 'still closed: the step stays');
  s.closed.clear();
  await s.scanner.gesture('gitlab.example', 'done');
  assert.deepEqual([s.names('c1'), s.names('c2')], [['a.pdf', 'one.pdf'], ['two.pdf']]);
  assert.deepEqual(s.scanner.state().gestures, []);
  assert.equal(s.lib.map('c2')[0].status, 'taken');
  assert.equal(s.window.connected, false);
});

test('the step opens the site and goes on by itself once it opens', async () => {
  const s = behind();
  await s.run();
  await s.scanner.gesture('gitlab.example', 'open');
  assert.ok(s.window.opened.includes(`${M}/mod/url/view.php?id=1`));
  s.closed.clear();
  await soon(() => !s.window.connected);
  assert.deepEqual(s.names('c2'), ['two.pdf']);
});

test('a skipped step is listed with its addresses and is not asked again', async () => {
  const s = behind();
  await s.run();
  await s.scanner.gesture('gitlab.example', 'skip');
  const state = s.scanner.state();
  assert.deepEqual(state.gestures, []);
  assert.deepEqual(state.courses[1].missed, [{ title: 'TP 2', url: `${M}/mod/url/view.php?id=2` }]);
  assert.equal(s.lib.map('c2')[0].status, 'skipped');
  assert.equal(s.window.connected, false);
});

test('a site a visit signs into asks nothing of the student', async () => {
  const sp = 'https://u.sharepoint.com';
  const closed = new Set(['u.sharepoint.com']);
  const at = `${sp}/personal/p/_layouts/15/stream.aspx?id=%2Fpersonal%2Fp%2FDocuments%2Fa.mp4`;
  const s = setup({
    pages: { [course(1)]: { links: [link(`${M}/mod/url/view.php?id=1`, 'Lecture 1')] } },
    redirects: { [`${M}/mod/url/view.php?id=1`]: `${sp}/:v:/g/x`, [`${sp}/:v:/g/x`]: at },
    closed,
    sso: ['u.sharepoint.com'],
  });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.deepEqual(state.gestures, []);
  assert.deepEqual(s.names('c1'), ['a.mp4']);
});

test('once signed in, the reading goes on in a window nobody sees', async () => {
  const s = setup({
    pages: { [course(1)]: { links: [link(`${M}/mod/folder/view.php?id=2`, 'TP')] }, [`${M}/mod/folder/view.php?id=2`]: { links: [link(`${M}/pluginfile.php/9/tp1.pdf`, 'tp1')] } },
    files: [`${M}/pluginfile.php/9/tp1.pdf`],
  }, undefined, false, [], true);
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  assert.deepEqual(s.names('c1'), ['tp1.pdf']);
  assert.deepEqual(s.window.opened, [], 'no tab opens in front of the student');
  assert.equal(s.window.connected, false);
  assert.deepEqual(s.behind.cookies, ['session']);
});

test('a site already signed in does not bring the window back, a lost session does', async () => {
  const site: Site = { pages: { [course(1)]: { links: [] }, [course(2)]: { links: [] } } };
  const s = setup(site, undefined, false, [`${M}/my/`], true);
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  await s.done();
  // All taken closes both windows: a course left shut keeps the hidden one
  site.redirects = { [course(2)]: 'https://idp.example/sso' };
  await s.scanner.open([{ courseId: 'c2', link: course(2) }]);
  s.scanner.scan();
  assert.equal((await s.done()).courses[0].stage, 'signin');
  for (let i = 0; i < 200 && s.launched.length < 3; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(s.launched.length, 3, 'the student is shown the window to sign in');
  await s.scanner.open([{ courseId: 'c2', link: course(2) }]);
  assert.equal(s.window.connected, true);
});

test('a step only the student can do shows the window, then hides it', async () => {
  const closed = new Set(['gitlab.example.be']);
  const doc = 'https://gitlab.example.be/a/b/-/blob/main/x.pdf';
  const s = setup({ pages: { [course(1)]: { links: [link(doc, 'x')] } }, closed }, async () => ({ files: [{ link: 0, kind: 'slides' }], open: [] }), false, [], true);
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  s.scanner.scan();
  const [step] = (await s.done()).gestures!;
  assert.equal(s.window.connected, false);
  await s.scanner.gesture(step.site, 'open');
  assert.equal(s.window.connected, true);
  s.window.cookies.push('signed');
  closed.clear();
  for (let i = 0; i < 200 && s.scanner.state().gestures?.length; i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(s.behind.cookies.includes('signed'), 'the sign-in done in the window reaches the hidden one');
  assert.equal(s.window.connected, false);
});

test('the window stays open while the pages of the courses are still to be read', async () => {
  const s = setup({ pages: { [course(1)]: { links: [] } } });
  await s.scanner.open([{ courseId: 'c1', link: course(1) }]);
  const release = s.scanner.hold();
  s.scanner.scan();
  await s.done();
  assert.equal(s.window.connected, true);
  release();
  for (let i = 0; i < 200 && s.window.connected; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(s.window.connected, false);
});

test('a check with no window takes only what was never seen, and asks no agent', async () => {
  const pdf = (n: string) => `${M}/pluginfile.php/9/${n}.pdf`;
  const page = { links: [link(pdf('a'), 'a')] };
  let asks = 0;
  const s = setup({ pages: { [course(1)]: page }, files: [pdf('a'), pdf('b')] }, async () => (asks++, { files: [], open: [] }));
  const check = () => s.scanner.refresh([{ courseId: 'c1', link: course(1) }]);

  assert.deepEqual((await check())[0].files.map((f) => f.name), ['a.pdf']);
  s.lib.removeSource('c1', s.lib.sources('c1')[0].id);
  page.links.push(link(pdf('b'), 'b'), link('https://elsewhere.example/page', 'autre'));
  const [again] = await check();
  assert.equal(again.stage, 'done');
  assert.deepEqual(again.files.map((f) => f.name), ['b.pdf']);
  assert.deepEqual(s.names('c1'), ['b.pdf'], 'what the student removed stays removed');
  assert.equal(asks, 0);
  assert.deepEqual(s.launched, [], 'no window was shown');
});

test('a check says that the sign-in has expired, and opens nothing', async () => {
  const s = setup({ redirects: { [course(1)]: `${M}/login/index.php` } });
  const [found] = await s.scanner.refresh([{ courseId: 'c1', link: course(1) }]);
  assert.equal(found.stage, 'signin');
  assert.deepEqual(s.launched, []);
});

test('a check signs back in through the school sign-on when Moodle alone has forgotten', async () => {
  const pdf = `${M}/pluginfile.php/9/a.pdf`;
  const s = setup({
    pages: { [course(1)]: { links: [link(pdf, 'a')] } },
    files: [pdf],
    redirects: { [course(1)]: `${M}/enrol/index.php` },
    signOn: `${M}/login/index.php`,
  });
  const [found] = await s.scanner.refresh([{ courseId: 'c1', link: course(1) }]);
  assert.equal(found.stage, 'done');
  assert.deepEqual(found.files.map((f) => f.name), ['a.pdf']);
  assert.deepEqual(s.launched, [], 'no window was shown');
});

test('no check beside a window the student has', async () => {
  const s = setup({ pages: { [course(1)]: { links: [] } } }, undefined, true);
  assert.deepEqual(await s.scanner.refresh([{ courseId: 'c1', link: course(1) }]), []);
  assert.deepEqual(s.window.opened, []);
});

test('an address that cannot be opened is said on its course, and the others are taken', async () => {
  const s = setup({ pages: { [course(1)]: { links: [link(`${M}/pluginfile.php/9/a.pdf`, 'a')] } }, files: [`${M}/pluginfile.php/9/a.pdf`] });
  await s.scanner.open([{ courseId: 'c1', link: 'moodle' }, { courseId: 'c2', link: course(1) }]);
  s.scanner.scan();
  const state = await s.done();
  assert.deepEqual(state.courses.map((c) => c.stage), ['error', 'done']);
  assert.match(state.courses[0].error!, /adresse/);
  assert.deepEqual(s.names('c2'), ['a.pdf']);
  await assert.rejects(s.scanner.open([{ courseId: 'c1', link: 'moodle' }]), /adresse/);
});
