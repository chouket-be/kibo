import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Runner } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { createPreparer } from '../server/prepare';
import { createReport } from '../server/report';

const dir = mkdtempSync(join(tmpdir(), 'sprint-ids-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const exam = { id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] };

/** A chapter as Gemini writes it, one card, one question and one exercise per subject. */
const written = (...subjects: string[]) => ({
  title: 'x',
  summary: 's',
  estimatedMinutes: 30,
  sections: subjects.map((s) => ({ title: `Partie ${s}`, markdown: s, keyPoints: [] })),
  glossary: subjects.map((s) => ({ term: s, def: s })),
  flashcards: subjects.map((s) => ({ q: `Carte ${s} ?`, a: s })),
  quiz: subjects.map((s) => ({ q: `Quiz ${s} ?`, options: ['a', 'b'], answer: 0, explain: '' })),
  exercises: subjects.map((s) => ({ title: s, difficulty: 'easy', statement: `Exercice ${s}`, hints: [], solution: s })),
});

/** Every item is true unless its text holds one of the words in `wrong`. */
function verdicts(ask: Parameters<Runner>[0], world: { wrong: string[]; checks: string[] }) {
  if (!(ask.schema as { properties: Record<string, unknown> }).properties.verdicts) return undefined;
  world.checks.push(ask.prompt);
  const items = [...ask.prompt.matchAll(/^\[(\w\d+)\] (.*)$/gm)];
  return { verdicts: items.map(([, id, text]) => ({ id, holds: !world.wrong.some((w) => text.includes(w)) })) };
}

/** A course with one chapter, rewritten by the real preparer. */
async function course(name: string) {
  const lib = createLibrary(join(dir, name));
  lib.saveSettings({ exams: [exam] });
  let answer: unknown;
  const world = { wrong: [] as string[], checks: [] as string[] };
  const run: Runner = async (ask) => verdicts(ask, world) ?? (typeof answer === 'function' ? answer() : answer);
  const changed: boolean[] = [];
  const p = createPreparer(lib, run, dir, (_c, _ch, revised) => changed.push(revised));
  const write = async (files: string[], next: unknown) => {
    answer = next;
    lib.saveOutline('c1', { chapters: [{ id: 'ch01', title: 'Un', description: '', files, include: true }], examFiles: [] });
    p.start();
    while (p.state().running) await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(p.state().errors, []);
    return lib.courses()[0].chapters[0];
  };
  const add = (text: string) => lib.addSource('c1', `${text}.txt`, Buffer.from(text), 'upload')!.id;
  return { lib, write, add, world, changed };
}

const ids = <T extends { id: string }>(list: T[], text: (x: T) => string) => Object.fromEntries(list.map((x) => [text(x), x.id]));

test('a completed chapter keeps what the student answered and only adds', async () => {
  const { write, add } = await course('more');
  const a = add('a'), b = add('b');
  await write([a], written('un', 'deux'));
  const ch = await write([a, b], written('trois', 'deux'));
  assert.deepEqual(ids(ch.flashcards, (c) => c.q), { 'Carte un ?': 'f1', 'Carte deux ?': 'f2', 'Carte trois ?': 'f3' });
  assert.deepEqual(ids(ch.quiz, (c) => c.q), { 'Quiz un ?': 'q1', 'Quiz deux ?': 'q2', 'Quiz trois ?': 'q3' });
  assert.deepEqual(ids(ch.exercises, (c) => c.statement), { 'Exercice un': 'e1', 'Exercice deux': 'e2', 'Exercice trois': 'e3' });
  assert.deepEqual(ids(ch.glossary, (c) => c.term), { un: 'g1', deux: 'g2', trois: 'g3' });
  // Sections are rewritten: a title that stays keeps its number, a new one takes a number never used
  assert.deepEqual(ids(ch.sections, (s) => s.title), { 'Partie trois': 's3', 'Partie deux': 's2' });
});

test('what the course no longer says is retired, what still holds keeps its results', async () => {
  const { write, add, world, changed } = await course('replaced');
  await write([add('v1')], written('un', 'deux'));
  world.wrong = ['deux'];
  const ch = await write([add('v2')], written('un', 'trois'));
  assert.deepEqual(ids(ch.flashcards, (c) => c.q), { 'Carte un ?': 'f1', 'Carte trois ?': 'f3' });
  assert.deepEqual(ids(ch.quiz, (c) => c.q), { 'Quiz un ?': 'q1', 'Quiz trois ?': 'q3' });
  assert.deepEqual(ids(ch.exercises, (c) => c.statement), { 'Exercice un': 'e1', 'Exercice trois': 'e3' });
  assert.deepEqual(ids(ch.glossary, (c) => c.term), { un: 'g1', trois: 'g3' });
  assert.deepEqual(ch.sections.map((c) => c.id), ['s3', 's4'], 'a section that was revised is to be read again');
  assert.deepEqual(changed, [false, true]);
});

test('a correction added as a new file also retires what it contradicts', async () => {
  const { write, add, world, changed } = await course('erratum');
  const a = add('a');
  await write([a], written('un', 'deux'));
  world.wrong = ['deux'];
  // The same question comes back with a corrected answer: a new number, the old result was about something false
  const fixed = written('deux');
  fixed.flashcards[0].a = 'corrigé';
  const ch = await write([a, add('erratum')], fixed);
  assert.deepEqual(ch.flashcards.map((c) => [c.id, c.a]), [['f1', 'un'], ['f3', 'corrigé']]);
  assert.deepEqual(changed, [false, true]);
});

test('a check that leaves a question without verdict changes nothing', async () => {
  const lib = createLibrary(join(dir, 'partial'));
  lib.saveSettings({ exams: [exam] });
  const run: Runner = async (ask) => ((ask.schema as { properties: Record<string, unknown> }).properties.verdicts ? { verdicts: [] } : written('un'));
  const p = createPreparer(lib, run, dir, () => {});
  const prepare = async (files: string[]) => {
    lib.saveOutline('c1', { chapters: [{ id: 'ch01', title: 'Un', description: '', files, include: true }], examFiles: [] });
    p.start();
    while (p.state().running) await new Promise((r) => setTimeout(r, 5));
  };
  const a = lib.addSource('c1', 'a.txt', Buffer.from('a'), 'upload')!.id;
  await prepare([a]);
  await prepare([a, lib.addSource('c1', 'b.txt', Buffer.from('b'), 'upload')!.id]);
  assert.equal(p.state().errors.length, 1);
  assert.deepEqual(lib.written('c1', 'ch01')!.files, [a]);
});

test('completing a chapter asks only for what is new, and none is a valid answer', async () => {
  const { lib, add } = await course('only-new');
  const asks: Parameters<Runner>[0][] = [];
  let answer: unknown = written('un');
  const world = { wrong: [] as string[], checks: [] as string[] };
  const p = createPreparer(lib, async (ask) => verdicts(ask, world) ?? (asks.push(ask), answer), dir, () => {});
  const prepare = async (files: string[]) => {
    lib.saveOutline('c1', { chapters: [{ id: 'ch01', title: 'Un', description: '', files, include: true }], examFiles: [] });
    p.start();
    while (p.state().running) await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(p.state().errors, []);
  };
  const a = add('a');
  await prepare([a]);
  answer = { ...written('un'), flashcards: [], quiz: [], exercises: [], glossary: [] };
  await prepare([a, add('b')]);
  const ask = asks.at(-1)!;
  assert.match(ask.prompt, /Carte un \?[\s\S]*Quiz un \?[\s\S]*Exercice un/);
  assert.match(ask.system, /only for what/);
  assert.equal((ask.schema as { properties: { flashcards: { minItems: number } } }).properties.flashcards.minItems, 0);
  assert.equal(lib.courses()[0].chapters[0].flashcards.length, 1);
});

for (const action of ['removal', 'correction'] as const) {
  test(`a ${action} during generation survives the rewrite without bringing back stale questions`, async () => {
    const { lib, write, add, world, changed } = await course(`concurrent-${action}`);
    const a = add('original');
    await write([a], written('un', 'deux'));
    if (action === 'correction') world.wrong = ['Carte deux ?'];
    let checks = 0;
    const report = createReport({
      library: lib,
      run: async () => {
        checks++;
        return { verdict: 'corrected', why: '', source: '', fixed: { q: 'A clearer question?', a: 'Corrected answer' } };
      },
      coach: { item: () => undefined, amend: () => {}, markHelped: () => {} },
      onChange: () => {},
    });
    const item = { courseId: 'c1', chapterId: 'ch01', id: 'f2', kind: 'card' as const };
    let generations = 0;
    const ch = await write([a, add('supplement')], async () => {
      generations++;
      await Promise.resolve();
      if (action === 'removal') report.remove(item);
      else assert.equal((await report.check({ ...item, note: 'Ambiguous' })).outcome, 'corrected');
      const output = written('deux', 'trois');
      output.flashcards[0] = { q: 'CARTE deux!', a: 'Stale answer' };
      if (action === 'correction') output.flashcards.push({ q: 'A clearer question?', a: 'Generated answer' });
      return output;
    });
    assert.deepEqual(ch.retired, ['f2']);
    assert.deepEqual(ch.flashcards, [
      { id: 'f1', q: 'Carte un ?', a: 'un' },
      ...(action === 'correction' ? [{ id: 'f3', q: 'A clearer question?', a: 'Corrected answer' }] : []),
      { id: action === 'correction' ? 'f4' : 'f3', q: 'Carte trois ?', a: 'trois' },
    ]);
    assert.equal(generations, 1);
    assert.equal(checks, action === 'correction' ? 1 : 0);
    assert.equal(world.checks.length, 1);
    assert.deepEqual(changed, [false, false]);
  });
}
