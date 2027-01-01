import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { type Ask, CoachError, type Runner } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { createPreparer } from '../server/prepare';

const dir = mkdtempSync(join(tmpdir(), 'sprint-reading-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const exam = { id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] };
const chapter = { title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] };

/** A PDF of blank pages: few words per page, so it is looked at. */
function pdf(pages: number, mark = '') {
  const kids = Array.from({ length: pages }, (_, i) => `${3 + i} 0 R`).join(' ');
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    `<</Type/Pages/Kids[${kids}]/Count ${pages}>>`,
    ...Array.from({ length: pages }, () => '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>'),
  ];
  let out = `%PDF-1.4\n%${mark}\n`;
  const at = objects.map((o, i) => {
    const here = out.length;
    out += `${i + 1} 0 obj${o}endobj\n`;
    return here;
  });
  const table = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(out);
}

const transcription = (ask: Ask, fill = '') => {
  const [from, to] = ask.files![0].pages!;
  return Array.from({ length: to - from + 1 }, (_, i) => `## Page ${from + i}: t\ncontenu ${from + i}${fill}`).join('\n');
};

/** A course with one chapter of `pages` pages, and past exams of `past` pages. */
function course(name: string, pages: number, past = 0) {
  const lib = createLibrary(join(dir, name));
  lib.saveSettings({ exams: [exam] });
  const deck = lib.addSource('c1', 'deck.pdf', pdf(pages, 'deck'), 'upload')!;
  const old = past ? lib.addSource('c1', 'old.pdf', pdf(past, 'old'), 'upload')! : null;
  lib.saveOutline('c1', { chapters: [{ id: 'ch01', title: 'Un', description: '', files: [deck.id], include: true }], examFiles: old ? [old.id] : [] });
  return { lib, deck, old, work: join(dir, name) };
}

async function prepare({ lib, work }: ReturnType<typeof course>, run: Runner) {
  const p = createPreparer(lib, run, work, () => {});
  p.start();
  for (let i = 0; i < 600 && p.state().running; i++) await new Promise((r) => setTimeout(r, 5));
  return p;
}

const range = (ask: Ask) => ask.files?.[0].pages?.join('-') ?? 'write';

test('every batch is told which pages of the document it holds', async () => {
  const asked: Ask[] = [];
  await prepare(course('numbers', 23), async (ask) => {
    asked.push(ask);
    return ask.files?.length ? transcription(ask) : chapter;
  });
  const second = asked.find((a) => range(a) === '11-20')!;
  assert.match(second.prompt, /pages 11 to 20 of a document of 23 pages/);
});

test('a missing page is asked once more, then said to be missing', async () => {
  const c = course('missing', 3);
  let reads = 0, material = '';
  await prepare(c, async (ask) => {
    if (!ask.files?.length) return (material = ask.prompt), chapter;
    reads++;
    return '## Page 1: a\nun\n## Page 3: c\ntrois';
  });
  assert.equal(reads, 2);
  assert.match(material, /## Page 2/);
  assert.match(c.lib.courses()[0].chapters[0].sourceCoverage?.warnings.join() ?? '', /deck\.pdf.*page 2/);
});

test('a second answer that is complete is kept, without a warning', async () => {
  let reads = 0;
  const c = course('again', 2);
  await prepare(c, async (ask) => {
    if (!ask.files?.length) return chapter;
    return ++reads === 1 ? '## Page 1: a\nun' : transcription(ask);
  });
  assert.deepEqual([reads, c.lib.courses()[0].chapters[0].sourceCoverage?.warnings], [2, []]);
});

test('a batch already read is never asked again, after a failure or a restart', async () => {
  const c = course('cache', 40);
  const first: string[] = [];
  await prepare(c, async (ask) => {
    if (range(ask) === '31-40') throw new CoachError('signin', 'plus connecté');
    first.push(range(ask));
    return transcription(ask);
  });
  const second: string[] = [];
  await prepare(c, async (ask) => {
    second.push(range(ask));
    return ask.files?.length ? transcription(ask) : chapter;
  });
  assert.deepEqual(first.sort(), ['1-10', '11-20', '21-30']);
  assert.deepEqual(second, ['31-40', 'write']);
});

test('the material is the same, in page order, though batches end out of order; never more than two at once', async () => {
  let now = 0, most = 0, material = '';
  await prepare(course('order', 40), async (ask) => {
    if (!ask.files?.length) return (material = ask.prompt), chapter;
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, range(ask) === '1-10' || range(ask) === '21-30' ? 30 : 1));
    now--;
    return transcription(ask);
  });
  assert.equal(most, 2);
  assert.deepEqual([...material.matchAll(/^contenu (\d+)/gm)].map((m) => Number(m[1])), Array.from({ length: 40 }, (_, i) => i + 1));
});

test('once a chapter exists, pages are read one batch at a time', async () => {
  const c = course('after', 30);
  c.lib.saveOutline('c1', { chapters: [...c.lib.outline('c1').chapters, { id: 'ch02', title: 'Deux', description: '', files: [c.lib.addSource('c1', 'b.pdf', pdf(30, 'b'), 'upload')!.id], include: true }], examFiles: [] });
  let now = 0, most = 0, written = 0;
  await prepare(c, async (ask) => {
    if (!ask.files?.length) return written++, chapter;
    now++;
    if (written) most = Math.max(most, now);
    await new Promise((r) => setTimeout(r, 2));
    now--;
    return transcription(ask);
  });
  assert.equal(most, 1);
});

test('past exams are only read until there is enough, and not kept as if read whole', async () => {
  const c = course('past', 1, 40);
  const asked: string[] = [];
  await prepare(c, async (ask) => {
    if (!ask.files?.length) return chapter;
    if (ask.files[0].path.includes(c.old!.id)) asked.push(range(ask));
    return transcription(ask, ' x'.repeat(300));
  });
  assert.deepEqual(asked, ['1-10']);
  assert.equal(c.lib.text('c1', c.old!.id), null);
});

test('the text budget records partial and omitted PDFs on the chapter after restart', async () => {
  const c = course('budget', 1);
  const second = c.lib.addSource('c1', 'late.pdf', pdf(1, 'late'), 'upload')!;
  const plan = { ...c.lib.outline('c1').chapters[0], files: [c.deck.id, second.id] };
  c.lib.saveOutline('c1', { chapters: [plan], examFiles: [] });
  const calls: Ask[] = [];
  const run: Runner = async (ask) => {
    calls.push(ask);
    return ask.files?.length ? transcription(ask, 'x'.repeat(310_000)) : chapter;
  };
  await prepare(c, run);
  const restored = createLibrary(c.lib.data);
  const read = restored.courses()[0].chapters[0];
  assert.deepEqual(read.sources, ['deck.pdf']);
  assert.deepEqual(read.sourceCoverage?.files.map(({ name, status, reason }) => [name, status, reason]), [
    ['deck.pdf', 'partial', 'budget'],
    ['late.pdf', 'planned', 'budget'],
  ]);
  assert.equal(restored.isCurrent('c1', plan), false);
  assert.doesNotMatch(calls.at(-1)!.prompt, /# File: late\.pdf/);
  assert.ok(calls.every((ask) => !ask.files?.some((file) => file.path.includes(second.id))), 'a PDF that cannot fit is not sent even for transcription');
  const before = calls.length;
  await prepare({ ...c, lib: restored }, run);
  assert.equal(calls.length, before, 'a known text-budget limit does not cause repeated writing');
  restored.removeSource('c1', second.id);
  await prepare({ ...c, lib: restored }, run);
  assert.equal(calls.length, before, 'removing an omitted PDF waits for the refreshed outline');
});

test('recorded transcription warnings survive a new preparer and cached reads', async () => {
  const c = course('warning-restart', 2);
  const run: Runner = async (ask) => ask.files?.length ? '## Page 1: a\nun' : chapter;
  await prepare(c, async (ask) => {
    if (!ask.files?.length) throw new CoachError('signin', 'offline');
    return run(ask);
  });
  await prepare({ ...c, lib: createLibrary(c.lib.data) }, run);
  const saved = createLibrary(c.lib.data).courses()[0].chapters[0];
  assert.match(saved.sourceCoverage?.warnings.join() ?? '', /deck\.pdf.*page 2/);
});

test('same-titled failures survive a later success and only retry on request', async () => {
  const c = course('failed', 1);
  const initial = c.lib.outline('c1').chapters[0];
  const files = ['first.txt', 'second.txt', 'third.txt'].map((name) => c.lib.addSource('c1', name, Buffer.from(name), 'upload')!.id);
  c.lib.saveOutline('c1', { chapters: files.map((id, i) => ({ ...initial, id: `ch0${i + 1}`, files: [id] })), examFiles: [] });
  let working = false;
  const attempts: string[] = [];
  const p = createPreparer(c.lib, async ({ prompt }) => {
    const name = /# File: (.+)/.exec(prompt)![1];
    attempts.push(name);
    if (!working && name !== 'third.txt') throw new Error('offline');
    return chapter;
  }, c.work, () => {});
  await p.start();
  assert.deepEqual(p.state().errors.map((e) => e.chapterId), ['ch01', 'ch02']);
  working = true;
  await p.start();
  assert.deepEqual(attempts, ['first.txt', 'first.txt', 'second.txt', 'second.txt', 'third.txt']);
  await p.retry('c1');
  assert.deepEqual(p.state().errors, []);
  assert.deepEqual(c.lib.courses()[0].chapters.map((c) => c.id), ['ch01', 'ch02', 'ch03']);
});

test('removing a file removes what was read of it, and a text is never left half written', () => {
  const lib = createLibrary(join(dir, 'remove'));
  const a = lib.addSource('c1', 'a.txt', Buffer.from('a'), 'upload')!;
  lib.saveText('c1', a.id, 'x');
  lib.saveText('c1', `${a.id}.p1`, 'x');
  const folder = join(dir, 'remove', 'courses', 'c1', 'text');
  writeFileSync(join(folder, 'other.md'), 'y');
  assert.deepEqual(readdirSync(folder).filter((f) => !f.endsWith('.md')), []);
  lib.removeSource('c1', a.id);
  assert.deepEqual(readdirSync(folder), ['other.md']);
});
