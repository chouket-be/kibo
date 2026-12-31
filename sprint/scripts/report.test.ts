import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Ask } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { keepIds } from '../server/prepare';
import { createReport } from '../server/report';
import type { Chapter } from '../src/types/course';

const dir = mkdtempSync(join(tmpdir(), 'sprint-report-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const chapter = (): Chapter => ({
  id: 'ch01', courseId: 'c1', num: 1, title: 'Routes', sources: ['Cours.pdf'], summary: '', estimatedMinutes: 30,
  sections: [{ id: 's1', title: 'Choix', markdown: 'Le plus long préfixe gagne.\n\n*Source : Cours.pdf, p. 6*', keyPoints: [] }],
  glossary: [], exercises: [],
  flashcards: [{ id: 'f1', q: 'Quelle route ?', a: 'La plus courte' }, { id: 'f2', q: 'Et /0 ?', a: 'Tout' }],
  quiz: [{ id: 'q1', type: 'mcq', q: '/0 couvre ?', options: ['rien', 'tout'], answer: 0, explain: '' }],
});

function setup(name: string, verdict: (ask: Ask) => unknown) {
  const library = createLibrary(join(dir, name));
  library.saveSettings({ step: 'done', exams: [{ id: 'c1', code: '', title: 'Réseaux', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  library.saveChapter('c1', chapter(), ['file1']);
  library.saveText('c1', 'file1', 'TEXTE DU FICHIER : préfixe le plus long.');
  const asks: Ask[] = [];
  const bank: Record<string, { question: string; modelAnswer: string; criteria: { text: string; points: number }[] }> = { e1: { question: 'Laquelle ?', modelAnswer: 'La /8', criteria: [{ text: 'La /8', points: 2 }] } };
  const did: unknown[][] = [];
  let changes = 0;
  const report = createReport({
    library,
    run: async (ask) => (asks.push(ask), verdict(ask)),
    coach: { item: (id) => bank[id], amend: (id, fixed) => void did.push(['amend', id, fixed]), markHelped: (id) => void did.push(['helped', id]) },
    onChange: () => changes++,
  });
  const now = () => library.written('c1', 'ch01')!;
  return { report, library, asks, now, did, changes: () => changes };
}
const ref = { courseId: 'c1', chapterId: 'ch01' };

test('a wrong card is replaced under a new number, with the page', async () => {
  const { report, asks, now, changes } = setup('card', () => ({ verdict: 'corrected', why: 'Le cours dit long.', source: 'Cours.pdf, p. 6', fixed: { q: 'Quelle route ?', a: 'La plus longue' } }));
  const got = await report.check({ ...ref, id: 'f1', kind: 'card', note: 'faux ?' });
  assert.deepEqual(got, { outcome: 'corrected', why: 'Le cours dit long.', source: 'Cours.pdf, p. 6', before: 'La plus courte', after: 'La plus longue' });
  assert.deepEqual(now().chapter.flashcards.map((c) => [c.id, c.a]), [['f2', 'Tout'], ['f3', 'La plus longue']]);
  assert.deepEqual(now().chapter.retired, ['f1']);
  assert.deepEqual(now().files, ['file1'], 'the chapter is still up to date');
  assert.equal(changes(), 1);
  assert.match(asks[0].prompt, /Le plus long préfixe gagne[\s\S]*TEXTE DU FICHIER/);
  assert.match(asks[0].prompt, /<answer>faux \?<\/answer>/);
});

test('a question the course cannot answer is removed, and its number never comes back', async () => {
  const { report, now } = setup('quiz', () => ({ verdict: 'removed', why: 'Pas dans le cours.', source: '' }));
  assert.equal((await report.check({ ...ref, id: 'q1', kind: 'quiz', note: '' })).outcome, 'removed');
  assert.deepEqual(now().chapter.quiz, []);
  const fresh = { ...chapter(), quiz: [{ id: 'q1', type: 'mcq' as const, q: 'Nouvelle ?', options: ['a', 'b'], answer: 0, explain: '' }] };
  const merged = keepIds(fresh, now().chapter, new Set(), false);
  assert.deepEqual(merged.quiz.map((q) => q.id), ['q2']);
  assert.deepEqual(merged.retired, ['q1']);
});

test('a confirmed item stays, and can still be removed', async () => {
  const { report, now, changes } = setup('confirmed', () => ({ verdict: 'confirmed', why: 'C’est juste.', source: 'Cours.pdf, p. 6' }));
  assert.equal((await report.check({ ...ref, id: 'f2', kind: 'card', note: '' })).outcome, 'confirmed');
  assert.equal(now().chapter.flashcards.length, 2);
  assert.equal(changes(), 0);
  report.remove({ ...ref, id: 'f2', kind: 'card' });
  assert.deepEqual(now().chapter.flashcards.map((c) => c.id), ['f1']);
  assert.equal(changes(), 1);
});

test('an unusable correction changes nothing', async () => {
  for (const fixed of [undefined, { q: '/0 ?', options: ['a', 'b'], answer: 5, explain: '' }]) {
    const { report, now } = setup(`bad-${!!fixed}`, () => ({ verdict: 'corrected', why: '', source: '', fixed }));
    await assert.rejects(report.check({ ...ref, id: 'q1', kind: 'quiz', note: '' }), /pas abouti/);
    assert.equal(now().chapter.quiz.length, 1);
  }
});

test('an exercise is corrected, removed or confirmed in the bank', async () => {
  const fixed = setup('exo', () => ({ verdict: 'corrected', why: 'w', source: '', fixed: { question: 'Laquelle ?', modelAnswer: 'La /16', criteria: [{ text: 'La /16', points: 2 }] } }));
  const got = await fixed.report.check({ ...ref, id: 'e1', kind: 'exercise', note: '' });
  assert.deepEqual([got.outcome, got.before, got.after], ['corrected', 'La /8', 'La /16']);
  assert.equal(fixed.did[0][0], 'amend');

  const right = setup('exo-ok', () => ({ verdict: 'confirmed', why: 'w', source: '' }));
  await right.report.check({ ...ref, id: 'e1', kind: 'exercise', note: '' });
  assert.deepEqual(right.did, [['helped', 'e1']], 'the reason may give the answer away');
  right.report.remove({ ...ref, id: 'e1', kind: 'exercise' });
  assert.deepEqual(right.did[1], ['amend', 'e1', null]);
});
