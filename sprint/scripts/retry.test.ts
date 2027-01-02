import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { CoachError, type Ask, type Runner } from '../server/agents/types';

const dir = mkdtempSync(join(tmpdir(), 'sprint-retry-'));
process.env.SPRINT_HOME = dir;
process.env.SPRINT_DATA = join(dir, 'data');
process.env.SPRINT_DRIVE = join(dir, 'drive');
process.env.SPRINT_AGY = join(dir, 'no-agy');
after(() => rmSync(dir, { recursive: true, force: true }));

// These modules capture the synthetic profile paths during module loading.
const { createApi } = await import('../server/api');
const { createLibrary } = await import('../server/library');
const { createPreparer } = await import('../server/prepare');
const { codexQuota } = await import('../server/agents/codex');

const exam = { id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] };
const written = { title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] };

function course(name: string, files: string[], run: Runner, canHear?: () => Promise<boolean>) {
  const data = join(dir, name);
  const lib = createLibrary(data);
  lib.saveSettings({ exams: [exam] });
  const ids = files.map((f) => lib.addSource('c1', f, Buffer.from(f), 'upload')!.id);
  const plan = (chosen: string[]) => lib.saveOutline('c1', { chapters: chosen.length ? [{ id: 'ch01', title: 'Un', description: '', files: chosen, include: true }] : [], examFiles: [] });
  plan(ids);
  mkdirSync(join(data, 'work'));
  const preparer = createPreparer(lib, run, join(data, 'work'), () => {}, undefined, canHear);
  const prepare = async () => {
    await preparer.start();
  };
  return { data, lib, ids, plan, preparer, prepare };
}

test('a failure holds for the same files only, and goes away with its chapter', async () => {
  let calls = 0;
  const c = course('changed', ['a.txt'], async () => {
    calls++;
    throw new Error('down');
  });
  await c.prepare();
  await c.prepare();
  assert.equal(calls, 2, 'unchanged inputs are not tried again by themselves');
  const other = c.lib.addSource('c1', 'b.txt', Buffer.from('b'), 'upload')!.id;
  c.plan([other]);
  assert.deepEqual(c.preparer.state().errors, [], 'the old error is not about these files');
  await c.prepare();
  assert.equal(calls, 4);
  assert.equal(c.preparer.state().errors.length, 1);
  c.plan([]);
  assert.deepEqual(c.preparer.state().errors, []);
});

test('a chapter written again keeps its ids, asks nothing twice, and keeps its content when it fails', async () => {
  let down = false;
  const asked: Ask[] = [];
  const c = course('rewrite', ['a.txt'], async (ask) => {
    asked.push(ask);
    if (down) throw new Error('down');
    return written;
  });
  await c.prepare();
  const first = c.lib.written('c1', 'ch01')!.chapter;
  assert.equal(first.generator, 1);
  c.lib.saveChapter('c1', { ...first, generator: undefined }, c.ids);

  down = true;
  await c.preparer.rewrite(['c1/ch01']);
  assert.equal(c.lib.written('c1', 'ch01')!.chapter.generator, undefined);
  assert.deepEqual(c.lib.rewrites(), ['c1/ch01'], 'still asked for');

  down = false;
  asked.length = 0;
  await c.preparer.rewrite(['c1/ch01']);
  const after = c.lib.written('c1', 'ch01')!.chapter;
  assert.equal(asked.length, 1, 'same files: nothing to check, only to write');
  assert.match(asked[0].prompt, /The chapter already has these sections[^\n]*\n- a/);
  assert.equal(after.generator, 1);
  assert.deepEqual([after.sections[0].id, after.flashcards[0].id, after.quiz[0].id], [first.sections[0].id, first.flashcards[0].id, first.quiz[0].id]);
  assert.deepEqual(c.lib.rewrites(), []);
});

test('a chapter from before coverage was kept, written again from the same files, loses nothing', async () => {
  const asked: Ask[] = [];
  const c = course('uncovered', ['a.txt'], async (ask) => (asked.push(ask), written));
  await c.prepare();
  const { sourceCoverage, generator, ...first } = c.lib.written('c1', 'ch01')!.chapter;
  c.lib.saveChapter('c1', first, c.ids);
  asked.length = 0;
  await c.preparer.rewrite(['c1/ch01']);
  const after = c.lib.written('c1', 'ch01')!.chapter;
  assert.equal(asked.length, 1, 'no check that could retire what the student learns');
  assert.deepEqual([after.sections[0].id, after.flashcards.map((x) => x.id), after.retired], [first.sections[0].id, first.flashcards.map((x) => x.id), undefined]);
});

test('a renamed section keeps the title and the read mark of the one it rewrites', async () => {
  const of = (...sections: { title: string; was?: string }[]) => ({ ...written, sections: sections.map((s) => ({ markdown: s.title, keyPoints: [], ...s })) });
  let answer = of({ title: 'Intro' }, { title: 'Lois' });
  const asked: Ask[] = [];
  const c = course('renamed', ['a.txt'], async (ask) => (asked.push(ask), answer));
  await c.prepare();
  // One renamed and moved, one that claims the same section again, one matched by its own title
  answer = of({ title: 'Pourquoi des lois ?', was: 'lois' }, { title: 'Encore', was: 'Lois' }, { title: 'Intro', was: 'Inconnu' });
  await c.preparer.rewrite(['c1/ch01']);
  const after = c.lib.written('c1', 'ch01')!.chapter;
  assert.deepEqual(after.sections.map((s) => [s.id, s.title]), [['s2', 'Lois'], ['s3', 'Encore'], ['s1', 'Intro']]);
  assert.ok(after.sections.every((s) => !('was' in s)));
  const schema = asked.at(-1)!.schema as { properties: { sections: { items: { required: string[] } } } };
  assert.ok(schema.properties.sections.items.required.includes('was'));
});

test('updating every course writes only old chapters again, updating one writes them all', async (t) => {
  let calls = 0;
  const run: Runner = async () => (calls++, written);
  const c = course('update', ['a.txt'], run);
  await c.prepare();
  const api = createApi(c.data, { run });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const update = async (body: object) => {
    calls = 0;
    const res = await fetch(`${url}/api/update`, { method: 'POST', body: JSON.stringify(body) });
    for (let i = 0; i < 200; i++) {
      if (!(await (await fetch(`${url}/api/prepare`)).json()).running) return { ok: res.ok, calls };
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail('update did not finish');
  };
  assert.deepEqual(await update({}), { ok: true, calls: 0 });
  assert.deepEqual(await update({ courseId: 'c1' }), { ok: true, calls: 1 });
  c.lib.saveChapter('c1', { ...c.lib.written('c1', 'ch01')!.chapter, generator: undefined }, c.ids);
  assert.deepEqual(await update({}), { ok: true, calls: 1 });
  assert.deepEqual(await update({ courseId: 'nope' }), { ok: false, calls: 0 });
});

test('the course pages are not read at launch once the student turned it off', async (t) => {
  const c = course('nocheck', ['a.txt'], async () => written);
  await c.prepare();
  c.lib.saveSettings({ step: 'done', webCheck: false, exams: [{ ...exam, links: ['https://moodle.example/course/view.php?id=1'] }] });
  c.lib.saveMap('c1', [{ url: 'https://moodle.example/mod/resource/view.php?id=1', title: 'a', section: '', kind: 'other', site: 'moodle.example', status: 'taken' }]);
  const api = createApi(c.data, { run: async () => written });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.equal((await (await fetch(`${url}/api/watch`)).json()).web.checking, false);
  await fetch(`${url}/api/settings`, { method: 'POST', body: JSON.stringify({ webCheck: true }) });
  assert.equal(c.lib.settings().webCheck, true);
});

test('one chapter is written again on request, its cost is measured, and nothing under the reserve', async (t) => {
  let left = 80, calls = 0;
  // Each writing takes three percent of the window
  const run: Runner = async (ask) => (calls++, ask.meter && (left -= 3), written);
  const c = course('one', ['a.txt'], async () => written);
  await c.prepare();
  const api = createApi(c.data, { run, quota: async () => ({ window: left, week: 90, missing: false }) });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (body: object) => fetch(`${url}/api/regenerate`, { method: 'POST', body: JSON.stringify(body) });
  const settled = async () => {
    for (let i = 0; i < 200 && (await (await fetch(`${url}/api/prepare`)).json()).running; i++) await new Promise((r) => setTimeout(r, 10));
  };
  assert.equal((await post({ courseId: 'c1', chapterId: 'nope' })).ok, false);
  assert.equal((await post({ courseId: 'c1', chapterId: 'ch01' })).ok, true);
  await settled();
  assert.equal(calls, 1);
  const usage = await (await fetch(`${url}/api/quota`)).json();
  assert.deepEqual([usage.window, usage.cost.chapter, usage.cost.summary], [77, 3, null]);
  left = 10;
  assert.equal((await post({ courseId: 'c1', chapterId: 'ch01' })).status, 429);
  assert.equal(calls, 1);
});

test('a mock exam says how far it is, is written once for a screen that asks again, and its cost per question is measured', async (t) => {
  let left = 80, calls = 0;
  const waiting: (() => void)[] = [];
  const question = { question: 'Q', criteria: [{ text: 'c', points: 2 }], modelAnswer: 'a', finalValues: [] };
  const c = course('mock', ['a.txt'], async () => written);
  await c.prepare();
  const run: Runner = async () => {
    calls++;
    left -= 2;
    await new Promise<void>((go) => waiting.push(go));
    return question;
  };
  const api = createApi(c.data, { run, quota: async () => ({ window: left, week: 90, missing: false }) });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const until = async (done: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 200 && !await done(); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(await done());
  };
  const written_ = async () => (await (await fetch(`${url}/api/mock?course=c1`)).json()).written;
  const post = () => fetch(`${url}/api/mock`, { method: 'POST', body: JSON.stringify({ courseId: 'c1', chapterIds: ['ch01'], count: 3 }) }).then((r) => r.json());
  const answer = () => waiting.splice(0).forEach((go) => go());
  assert.equal(await written_(), null);
  const first = post();
  await until(() => waiting.length === 2);
  const again = post();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(await written_(), 0);
  answer();
  await until(() => waiting.length === 1);
  assert.equal(await written_(), 2);
  answer();
  const [a, b] = await Promise.all([first, again]);
  assert.equal(calls, 3);
  assert.equal(a.questions.length, 3);
  assert.deepEqual(b.questions, a.questions);
  assert.equal(await written_(), null);
  // Six percent for three questions, counted once although two screens asked
  await until(async () => (await (await fetch(`${url}/api/quota`)).json()).cost.question !== null);
  assert.equal((await (await fetch(`${url}/api/quota`)).json()).cost.question, 2);
});

test('the windows of ChatGPT are told apart by their length, and said as what is left', async () => {
  const week = { usedPercent: 40, windowDurationMins: 10_080 };
  assert.deepEqual(codexQuota({ rateLimits: { primary: week, secondary: { usedPercent: 120, windowDurationMins: 300 } } }), { window: 0, week: 60, missing: false });
  assert.deepEqual(codexQuota({}), { window: null, week: null, missing: false });
});

test('start after signing in again writes the chapter that was refused', async (t) => {
  let signedIn = false;
  const c = course('signin', ['a.txt'], async () => written);
  const api = createApi(c.data, { run: async (ask) => {
    if (!(ask.schema as { properties: Record<string, unknown> }).properties.sections) return { chapters: [], examFiles: [] };
    if (!signedIn) throw new CoachError('signin', 'Connecte-toi.');
    return written;
  } });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const start = async () => {
    await fetch(`${url}/api/start`, { method: 'POST', body: '{}' });
    for (let i = 0; i < 200; i++) {
      const state = await (await fetch(`${url}/api/prepare`)).json();
      if (!state.running) return state;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail('preparation did not finish');
  };
  assert.equal((await start()).errors.length, 1);
  signedIn = true;
  assert.deepEqual((await start()).errors, []);
  assert.ok(c.lib.hasChapter('c1', 'ch01'));
});

test('an unhearable recording added to a written chapter is noted without writing it again', async () => {
  let gemini = false;
  const asked: Ask[] = [];
  const c = course('deferred', ['a.txt'], async (ask) => {
    asked.push(ask);
    if (ask.files?.length) return '[00:00:00] bonjour';
    const props = (ask.schema as { properties: Record<string, unknown> }).properties;
    return props.verdicts ? { verdicts: ['f1', 'q1'].map((id) => ({ id, holds: true })) } : written;
  }, async () => gemini);
  await c.prepare();
  assert.equal(asked.length, 1);
  // One second of MP3 frames and a little more, so that there is a piece to listen to
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const sound = c.lib.addSource('c1', 'cours.mp3', Buffer.concat(Array(60).fill(frame)), 'upload')!.id;
  c.plan([...c.ids, sound]);
  await c.prepare();
  await c.prepare();
  assert.equal(asked.length, 1, 'unchanged documents are not written again');
  const legacy = join(c.data, 'courses', 'c1', 'chapters', 'ch01.json.files');
  assert.equal(readFileSync(legacy, 'utf8'), c.ids[0], 'a deferred recording must remain eligible on an older device');
  assert.deepEqual(c.lib.written('c1', 'ch01')!.chapter.sourceCoverage!.files.map((f) => [f.status, f.reason]), [['sent', undefined], ['planned', 'deferred']]);
  assert.match(c.preparer.state().warnings.join(), /cours\.mp3/);
  gemini = true;
  await c.prepare();
  assert.deepEqual(c.preparer.state().errors, []);
  assert.deepEqual(c.lib.written('c1', 'ch01')!.chapter.sourceCoverage!.files.map((f) => f.status), ['sent', 'sent']);
  assert.equal(readFileSync(legacy, 'utf8'), [...c.ids, sound].sort().join());
});

test('removing the last deferred recording updates coverage without reviewing or rewriting the chapter', async () => {
  let calls = 0;
  const c = course('removed', ['a.txt', 'cours.mp3'], async () => {
    calls++;
    return written;
  }, async () => false);
  await c.prepare();
  const [document, audio] = c.ids;
  const before = c.lib.written('c1', 'ch01')!.chapter;
  assert.equal(before.sourceCoverage!.files.find((f) => f.id === audio)?.reason, 'deferred');
  calls = 0;
  c.lib.removeSource('c1', audio);
  await c.prepare();
  assert.equal(calls, 0, 'a background preparation can run before the outline refresh');
  assert.deepEqual(c.preparer.missing(), []);
  await c.preparer.outline(exam);
  await c.prepare();
  assert.equal(calls, 0);
  assert.deepEqual(c.preparer.state().errors, []);
  const after = c.lib.written('c1', 'ch01')!.chapter;
  assert.deepEqual(after.quiz, before.quiz);
  assert.deepEqual(after.sourceCoverage!.files.map((f) => f.id), [document]);
  assert.ok(c.lib.isCurrent('c1', c.lib.outline('c1').chapters[0]));
});

test('manual replacement waits for the refreshed outline before revising a written chapter', async () => {
  let writes = 0, reviews = 0;
  const c = course('manual', ['a.txt', 'b.txt'], async (ask) => {
    assert.ok(ask.schema && 'properties' in ask.schema);
    const props = ask.schema.properties;
    assert.ok(props && typeof props === 'object');
    if ('chapters' in props) return { chapters: [{ existing: 0, files: [0] }], examFiles: [] };
    if ('verdicts' in props) {
      reviews++;
      return { verdicts: ['f1', 'q1'].map((id) => ({ id, holds: true })) };
    }
    writes++;
    return written;
  });
  await c.prepare();
  const before = c.lib.written('c1', 'ch01')!.chapter;
  c.lib.removeSource('c1', c.ids[1]);
  await c.prepare();
  assert.deepEqual([reviews, writes], [0, 1]);
  const replacement = c.lib.addSource('c1', 'b.txt', Buffer.from('new'), 'upload')!.id;
  await c.prepare();
  assert.deepEqual([reviews, writes], [0, 1]);
  await c.preparer.outline(exam);
  await c.prepare();
  assert.deepEqual(c.preparer.state().errors, []);
  assert.deepEqual([reviews, writes], [1, 2]);
  const after = c.lib.written('c1', 'ch01')!;
  assert.deepEqual(after.files, [c.ids[0], replacement]);
  assert.deepEqual(after.chapter.quiz, before.quiz);
});

test('an unwritten chapter without remaining sources is not counted as done', async () => {
  const c = course('no-sources', ['a.txt'], async () => written);
  c.lib.removeSource('c1', c.ids[0]);
  await c.prepare();
  const { done, total, errors } = c.preparer.state();
  assert.deepEqual([done, total, errors], [0, 1, []]);
  assert.deepEqual(c.preparer.missing(), []);
});

test('an empty transcription is asked again on retry instead of being kept', async () => {
  let answer = '';
  let looked = 0;
  const c = course('empty', ['page.png'], async (ask) => (ask.files?.length ? (looked++, answer) : written));
  await c.prepare();
  assert.equal(c.preparer.state().errors.length, 1);
  const before = looked;
  answer = '## Page 1: Cours\nTexte';
  await c.preparer.retry();
  assert.equal(looked, before + 1);
  assert.deepEqual(c.preparer.state().errors, []);
});
