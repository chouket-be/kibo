// Restoring a backup and undoing it, with the real stores: courses, profile, learner card and progress go together.
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { SAMPLE, type StoredCatalog } from '../src/store/catalog';
import { catalogRevision, readCatalog, writeCatalog } from '../src/store/catalogStorage';
import { useSendCopy, useWindowCopy } from '../src/engine/windowCopy';
import { CourseProvider, useCourseCatalog, type CourseCatalogValue } from '../src/store/courseStore';
import { addToCard, EMPTY_CARD, loadCard, saveCard } from '../src/store/learner';
import { backupText, DEFAULT_PROFILE, loadProfile, readBackup, restoreBackup, saveProfile } from '../src/store/profile';
import { DEFAULT_STATE, loadState } from '../src/store/state';
import { StudyProvider, useStudyStore, type StudyContextValue } from '../src/store/useStudyStore';
import { db, fault, installStorage, local, resetStorage } from './fake-storage';

installStorage();
// The providers draw nothing: React only needs a place to attach.
const target = () => ({ addEventListener() {}, removeEventListener() {} });
const html = { setAttribute() {}, removeAttribute() {}, style: { setProperty() {} } };
const page = { ...target(), nodeType: 9, documentElement: html, visibilityState: 'visible' };
const frame: Record<string, unknown> = { ...target(), document: page, setTimeout, clearTimeout, HTMLIFrameElement: class {} };
Object.assign(globalThis, { window: frame, document: page });
// The workspace file of the desktop app, when a test has one, and its engine; no other address answers.
let file: string | null = null;
const json = (text: string) => new Response(text, { headers: { 'content-type': 'application/json' } });
/** The copy the engine holds, and what the window asked about it and sent. */
const held = { copy: null as string | null, fails: 0, asked: 0, sent: [] as unknown[] };
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  if (url === '/api/backup') {
    if (init?.method === 'POST') held.sent.push(init.body);
    else if (held.asked++ < held.fails) return new Response('', { status: 503 });
    return json(JSON.stringify({ copy: held.copy }));
  }
  if (String(url).includes('workspace-bundle') && file !== null) return json(file);
  if (url === '/api/app' && frame.atelierInstaller) return json('{"courses":[],"settings":{"periodStart":""}}');
  return new Response('', { status: 404 });
}) as typeof fetch;

let catalog: CourseCatalogValue;
let study: StudyContextValue;
const Probe = () => {
  catalog = useCourseCatalog();
  study = useStudyStore();
  return null;
};
const settle = async (ready: () => boolean = () => true) => {
  for (let i = 0; i < 100; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2));
    if (i > 4 && ready()) return;
  }
  assert.fail('The page never settled');
};

const KEY = 'my-term';
const named = (title: string, storageKey = KEY): StoredCatalog => ({
  term: { ...SAMPLE.term, storageKey },
  courses: [{ ...SAMPLE.courses[0], title }],
  updatedAt: 1,
});
const entry = (item: string) => ({ at: Date.parse('2027-01-05T12:00:00'), chapter: 'c:ch1', item, kind: 'quiz' as const, score: 1, first: true });
const mine = { ...DEFAULT_PROFILE, studies: 'Mine' };
const theirs = { ...DEFAULT_PROFILE, studies: 'Restored' };
const progress = (name: string, updatedAt: number) => ({ ...DEFAULT_STATE, updatedAt, readSections: { [`c:ch1:${name}`]: true } });
const backup = (key = KEY) => backupText(progress('restored', 50), theirs, addToCard(EMPTY_CARD, 'phone', entry('q2')), named('Restored', key));
const read = () => Object.keys(study.state.readSections).filter((k) => study.state.readSections[k]);
const titles = async () => [catalog.ownCourses[0].title, (await readCatalog())?.courses[0].title];
const devices = () => Object.keys(loadCard().lines).map((line) => line.split('|')[0]).sort();

const LOSSES = 'all' as unknown as string[];
function restore(text: string) {
  const from = { key: catalog.termConfig.storageKey, updatedAt: study.state.updatedAt };
  const { restoreCatalog } = catalog;
  const { adoptRestoredProgress } = study;
  return restoreBackup(text, from.key, study.saveIsNewer, (raw, key, prepare) => restoreCatalog(raw, key, LOSSES, prepare),
    (restored) => adoptRestoredProgress(restored, from));
}

async function assertBefore(key = KEY) {
  assert.deepEqual(await titles(), ['Mine', 'Mine']);
  assert.equal(loadProfile()?.studies, 'Mine');
  assert.deepEqual(devices(), ['laptop']);
  assert.deepEqual(read(), ['c:ch1:mine']);
  assert.deepEqual(loadState(key).readSections, { 'c:ch1:mine': true });
}
async function assertRestored(key = KEY) {
  assert.deepEqual(await titles(), ['Restored', 'Restored']);
  assert.equal(loadProfile()?.studies, 'Restored');
  assert.deepEqual(devices(), ['laptop', 'phone']);
  assert.deepEqual(read(), ['c:ch1:restored']);
  assert.deepEqual(loadState(key).readSections, { 'c:ch1:restored': true });
}

let n = 0;
async function test(name: string, run: () => Promise<void>) {
  resetStorage();
  file = null;
  delete frame.atelierInstaller;
  await writeCatalog(named('Mine'), null);
  saveProfile(mine);
  saveCard(addToCard(EMPTY_CARD, 'laptop', entry('q1')));
  local.set(KEY, JSON.stringify(progress('mine', 10)));
  const container = { ...target(), nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, textContent: '' };
  const root = createRoot(container as never, { onUncaughtError: (error) => { console.error(error); process.exitCode = 1; } });
  const start = async () => {
    root.render(createElement(CourseProvider, null, createElement(StudyProvider, null, createElement(Probe))));
    await settle(() => catalog?.isLoaded && study.progressKey === catalog.termConfig.storageKey);
  };
  try {
    await start();
    await run();
    n++;
  } catch (error) {
    console.error('FAIL', name, error);
    process.exitCode = 1;
  } finally {
    root.unmount();
    await settle();
  }
}

/** The next save of the catalog ends after this. */
const during = (run: () => void) => { fault.beforeCommit = run; };

await test('a restore is undone whole', async () => {
  await assertBefore();
  assert.deepEqual(await restore(backup()), { ok: true });
  await settle();
  await assertRestored();
  assert.equal(catalog.undoImport, null, 'the courses are not undone alone');
  assert.equal(await study.undoProgressImport!(), true);
  await settle();
  await assertBefore();
  assert.equal(study.undoProgressImport, null);
  assert.equal(study.unsavedProgress.length, 0);
});

await test('a backup of another term is undone too', async () => {
  const own = local.get(KEY);
  assert.deepEqual(await restore(backup('other-term')), { ok: true });
  await settle(() => study.progressKey === 'other-term');
  await assertRestored('other-term');
  assert.equal(local.get(KEY), own);
  assert.equal(await study.undoProgressImport!(), true);
  await settle(() => study.progressKey === KEY);
  await assertBefore();
  assert.deepEqual(loadState('other-term').readSections, {});
});

await test('from the sample, undoing clears the courses', async () => {
  assert.ok(await catalog.showSample());
  await settle(() => study.progressKey === SAMPLE.term.storageKey);
  assert.deepEqual(await restore(backup()), { ok: true });
  await settle(() => study.progressKey === KEY);
  assert.equal(await study.undoProgressImport!(), true);
  await settle(() => study.progressKey === SAMPLE.term.storageKey);
  assert.equal(catalog.isCustom, false);
  assert.equal(await readCatalog(), null);
  assert.deepEqual(loadState(KEY).readSections, { 'c:ch1:mine': true });
});

for (const [key, text] of [[KEY, JSON.stringify(progress('other-tab', 20))], ['kibo:profile:v1', JSON.stringify({ ...mine, studies: 'Other tab' })]]) {
  await test(`${key} written by another tab while the courses are saved: that stays, and nothing else is restored`, async () => {
    during(() => local.set(key, text));
    assert.deepEqual(await restore(backup()), { ok: false, reason: 'storage' });
    await settle();
    assert.equal(local.get(key), text);
    assert.deepEqual(await titles(), ['Mine', 'Mine']);
    assert.deepEqual(devices(), ['laptop']);
    assert.deepEqual(read(), ['c:ch1:mine']);
    if (key === KEY) assert.equal(loadProfile()?.studies, 'Mine');
    else assert.deepEqual(loadState(KEY).readSections, { 'c:ch1:mine': true });
  });
}

await test('an answer given in this tab during the restore is kept', async () => {
  const running = restore(backup());
  // React draws a click at once.
  flushSync(() => study.toggleSectionRead('c', 'ch1', 'new'));
  assert.deepEqual(await running, { ok: false, reason: 'storage' });
  study.retrySave();
  await settle();
  assert.deepEqual(await titles(), ['Mine', 'Mine']);
  assert.deepEqual(read(), ['c:ch1:mine', 'c:ch1:new']);
  assert.deepEqual(Object.keys(loadState(KEY).readSections), ['c:ch1:mine', 'c:ch1:new']);
  assert.equal(study.unsavedProgress.length, 0);
  assert.equal(loadProfile()?.studies, 'Mine');
});

await test('an answer given in this tab during an undo is kept', async () => {
  assert.ok((await restore(backup())).ok);
  await settle();
  const running = study.undoProgressImport!();
  flushSync(() => study.toggleSectionRead('c', 'ch1', 'new'));
  assert.equal(await running, false);
  study.retrySave();
  await settle();
  assert.deepEqual(await titles(), ['Restored', 'Restored']);
  assert.deepEqual(read(), ['c:ch1:restored', 'c:ch1:new']);
  assert.deepEqual(Object.keys(loadState(KEY).readSections), ['c:ch1:restored', 'c:ch1:new']);
  assert.equal(study.undoProgressImport, null);
});

await test('progress written by another tab while an undo is saved stops the whole undo', async () => {
  assert.ok((await restore(backup())).ok);
  await settle();
  const text = JSON.stringify(progress('other-tab', 20));
  during(() => local.set(KEY, text));
  assert.equal(await study.undoProgressImport!(), false);
  await settle();
  assert.equal(local.get(KEY), text);
  assert.deepEqual(await titles(), ['Restored', 'Restored']);
  assert.equal(loadProfile()?.studies, 'Restored');
  assert.deepEqual(devices(), ['laptop', 'phone']);
});

await test('courses changed since the restore close its undo', async () => {
  assert.ok((await restore(backup())).ok);
  await settle();
  const undo = study.undoProgressImport!;
  assert.ok((await catalog.editCatalog((now) => ({ ...now, courses: [{ ...now.courses[0], title: 'Edited' }] }))).ok);
  await settle();
  assert.equal(study.undoProgressImport, null);
  assert.equal(await undo(), false, 'a click that was already on its way');
  assert.deepEqual(await titles(), ['Edited', 'Edited']);
  assert.deepEqual(read(), ['c:ch1:restored']);
  assert.equal(loadProfile()?.studies, 'Restored');
});

await test('courses saved by another tab since the restore stay, with the progress restored beside them', async () => {
  assert.ok((await restore(backup())).ok);
  await settle();
  await writeCatalog(named('Other tab'), catalogRevision(await readCatalog()));
  assert.equal(await study.undoProgressImport!(), false);
  await settle();
  assert.deepEqual(await titles(), ['Restored', 'Other tab']);
  assert.deepEqual(loadState(KEY).readSections, { 'c:ch1:restored': true });
  assert.equal(loadProfile()?.studies, 'Restored');
  const refused = await catalog.editCatalog((now) => ({ ...now, courses: [{ ...now.courses[0], title: 'Stale' }] }));
  assert.match((refused as { errors: string[] }).errors[0], /reload the page/);
  assert.deepEqual(await titles(), ['Restored', 'Other tab']);
});

await test('nothing is restored over courses another tab saved', async () => {
  await writeCatalog(named('Other tab'), catalogRevision(await readCatalog()));
  assert.equal((await restore(backup())).ok, false);
  await settle();
  assert.deepEqual(await titles(), ['Mine', 'Other tab']);
  assert.equal(loadProfile()?.studies, 'Mine');
  assert.deepEqual(loadState(KEY).readSections, { 'c:ch1:mine': true });
});

await test('a restore and its undo work on the fallback', async () => {
  fault.db = 'open';
  assert.ok((await restore(backup())).ok);
  await settle();
  await assertRestored();
  assert.equal(await study.undoProgressImport!(), true);
  await settle();
  await assertBefore();
  fault.db = null;
  assert.deepEqual(await titles(), ['Mine', 'Mine']);
  assert.equal((db.get('active') as StoredCatalog).courses[0].title, 'Mine');
});

await test('the workspace file of the desktop app follows the restore and its undo', async () => {
  frame.atelierInstaller = {
    saveCatalogBundle: async (text: string, expected: string | null) => {
      if (file !== expected) return { ok: false, reason: 'changed' };
      file = text;
      return { ok: true };
    },
  };
  assert.ok((await catalog.editCatalog((now) => ({ ...now }))).ok);
  await settle();
  assert.ok((await restore(backup())).ok);
  await settle();
  assert.equal(JSON.parse(file!).courses[0].title, 'Restored');
  assert.equal(await study.undoProgressImport!(), true);
  await settle();
  assert.equal(JSON.parse(file!).courses[0].title, 'Mine');
  await assertBefore();

  // The assistant writes the file after a restore: its work stays.
  assert.ok((await restore(backup())).ok);
  await settle();
  file = file!.replace('"Restored"', '"Assistant"');
  assert.equal(await study.undoProgressImport!(), false);
  await settle();
  assert.equal(JSON.parse(file!).courses[0].title, 'Assistant');
  assert.equal(catalog.ownCourses[0].title, 'Assistant');
  assert.deepEqual(read(), ['c:ch1:restored']);
});

await test('a chapter typed by hand comes back from the backup that goes to the Drive', async () => {
  const typed = { ...named('Typed'), courses: [{ ...SAMPLE.courses[0], title: 'Typed', chapters: [{ ...SAMPLE.courses[0].chapters[0], handWritten: true }] }] };
  const checked = readBackup(backupText(progress('typed', 60), null, undefined, typed));
  assert.ok(checked.ok && checked.backup.catalog);
  const [course] = JSON.parse(checked.backup.catalog.text).courses;
  assert.equal(course.chapters[0].handWritten, true);
  assert.deepEqual(course.chapters[0].sections, SAMPLE.courses[0].chapters[0].sections);
});

await test('the last mock exam comes back with a backup, and one without exams still restores', async () => {
  const key = 'kibo:exam:quiz:c';
  const exam = (endsAt: number) => JSON.stringify({ items: [], endsAt, submittedAt: endsAt });
  const old = backup();
  local.set(key, exam(5));
  const text = backup();
  local.delete(key);
  assert.deepEqual(await restore(text), { ok: true });
  await settle();
  assert.equal(local.get(key), exam(5));
  assert.equal(await study.undoProgressImport!(), true);
  await settle();
  assert.equal(local.get(key), undefined);
  // An attempt made since the backup is not replaced
  local.set(key, exam(9));
  assert.deepEqual(await restore(text), { ok: true });
  await settle();
  assert.deepEqual(await restore(old), { ok: true });
  assert.equal(local.get(key), exam(9));

  const damaged = readBackup(JSON.stringify({ ...JSON.parse(old), exams: { [key]: '{cut', 'kibo:profile:v1': exam(1) } }));
  assert.deepEqual(damaged.ok && damaged.backup.exams, []);
});

/** A window of the desktop app, opened and closed: its waits last an instant. */
async function openWindow(done: () => boolean) {
  let copy: ReturnType<typeof useSendCopy> | undefined;
  let offered = false;
  const Window = () => {
    catalog = useCourseCatalog();
    offered = useWindowCopy();
    copy = useSendCopy();
    return null;
  };
  const container = { ...target(), nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, textContent: '' };
  const root = createRoot(container as never);
  root.render(createElement(CourseProvider, null, createElement(StudyProvider, null, createElement(Window))));
  await settle(() => catalog.isLoaded && catalog.engine.present && done());
  // Long enough for a send that was due
  await new Promise((resolve) => setTimeout(resolve, 30));
  const seen = { offered, ready: copy!.ready, sent: held.sent.length };
  root.unmount();
  return seen;
}

async function desktop(copy: string, run: () => Promise<void>) {
  Object.assign(held, { copy, fails: 0, asked: 0, sent: [] });
  frame.atelierInstaller = {};
  frame.setTimeout = (run: () => void, ms: number) => setTimeout(run, Math.min(ms, 5));
  frame.dispatchEvent = (event: Event) => events.dispatchEvent(event);
  frame.addEventListener = events.addEventListener.bind(events);
  frame.removeEventListener = events.removeEventListener.bind(events);
  try {
    await run();
  } finally {
    Object.assign(frame, target(), { setTimeout });
  }
}
const events = new EventTarget();

await test('nothing is sent until the copy has been read, however long that takes', () => desktop(backup(), async () => {
  local.delete(KEY);
  held.fails = Infinity;
  assert.deepEqual(await openWindow(() => held.asked > 2), { offered: false, ready: false, sent: 0 });
  // The student answers a question meanwhile, and opens Tiwi again
  local.set(KEY, JSON.stringify(progress('after', 70)));
  held.fails = held.asked + 1;
  assert.deepEqual(await openWindow(() => held.asked > held.fails), { offered: true, ready: false, sent: 0 });
}));

await test('a copy from a newer Tiwi is offered, never written over', () => desktop(JSON.stringify({ ...JSON.parse(backup()), version: 999 }), async () => {
  local.delete(KEY);
  assert.deepEqual(await openWindow(() => held.asked > 0), { offered: true, ready: false, sent: 0 });
}));

await test('a window that had work is not asked again when a new term empties it', () => desktop(backup(), async () => {
  assert.equal((await openWindow(() => held.sent.length > 0)).ready, true);
  local.delete(KEY);
  held.sent = [];
  const next = await openWindow(() => held.sent.length > 0);
  assert.deepEqual([next.offered, next.ready, held.asked], [false, true, 0]);
}));

await test('an unreadable workspace file sends no copy to the Drive', async () => {
  frame.atelierInstaller = {};
  local.set('tiwi:copy-offer', 'settled');
  for (const [bundle, sends] of [[JSON.stringify({ ...named('Read'), kind: 'term-bundle' }), true], ['{', false]] as const) {
    file = bundle;
    let copy: ReturnType<typeof useSendCopy> | undefined;
    const Copy = () => {
      catalog = useCourseCatalog();
      copy = useSendCopy();
      return null;
    };
    const container = { ...target(), nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page, textContent: '' };
    const root = createRoot(container as never);
    root.render(createElement(CourseProvider, null, createElement(StudyProvider, null, createElement(Copy))));
    await settle(() => catalog.isLoaded && catalog.engine.present);
    assert.equal(catalog.workspaceErrors.length > 0, !sends);
    assert.equal(copy!.ready, sends);
    root.unmount();
  }
});

console.log(`Restore: ${n} tests passed`);
process.exit();
