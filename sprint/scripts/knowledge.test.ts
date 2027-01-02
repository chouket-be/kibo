import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { correct, guidance, knownLines } from '../server/knowledge';

const note = '- Mixes up BFS and DFS\n- Masters graph vocabulary\n';
const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

test('the lines of a note are what the assistant knows', () => {
  assert.deepEqual(texts(knownLines(note, [])), ['Mixes up BFS and DFS', 'Masters graph vocabulary']);
});

test('each line keeps the heading it was noted under, corrected or not', () => {
  const headed = '- Mastered:\n  - Merge sort cost\n## To work on\n- Reads the question too fast\n';
  assert.deepEqual(knownLines(headed, []).map((l) => [l.under, l.text]), [['Mastered', 'Merge sort cost'], ['To work on', 'Reads the question too fast']]);
  const fixes = correct([], 'Merge sort cost', 'Both sort costs');
  assert.deepEqual(knownLines(headed, fixes).map((l) => [l.under, l.text]), [['To work on', 'Reads the question too fast'], ['Mastered', 'Both sort costs']]);
});

test('a note written in Markdown is read without its signs, and can still be corrected', () => {
  const noted = '- **Mastered:**\n  - Runs `iperf` on *real* __init__ code, x**2 and y**3\n- **Recurring mistakes:**\n  - Confusing **workloads** with parameters\n';
  assert.deepEqual(knownLines(noted, []).map((l) => [l.under, l.text]), [
    ['Mastered', 'Runs iperf on real __init__ code, x**2 and y**3'],
    ['Recurring mistakes', 'Confusing workloads with parameters'],
  ]);
  // Answered when the signs were still shown: it must keep holding
  const fixes = correct([], 'Confusing **workloads** with parameters', 'I tell them apart now');
  assert.deepEqual(texts(knownLines(noted, fixes)), ['Runs iperf on real __init__ code, x**2 and y**3', 'I tell them apart now']);
  assert.doesNotMatch(guidance(noted, fixes), /Confusing/);
});

test('a corrected line replaces the old one, and the request says to trust the student', () => {
  const fixes = correct([], 'Mixes up BFS and DFS', 'I know the difference now');
  assert.deepEqual(texts(knownLines(note, fixes)), ['Masters graph vocabulary', 'I know the difference now']);
  const asked = guidance(note, fixes);
  assert.doesNotMatch(asked, /Mixes up/);
  assert.match(asked, /trust this over the note:\n- I know the difference now/);
});

test('a forgotten line is gone and is never named again, even when the note repeats it', () => {
  const fixes = correct([], 'Mixes up BFS and DFS', null);
  assert.deepEqual(texts(knownLines(note, fixes)), ['Masters graph vocabulary']);
  assert.doesNotMatch(guidance(`${note}- Still **mixes up BFS and DFS**.\n`, fixes), /mixes up/i);
});

test('correcting then forgetting leaves no earlier wording behind', () => {
  const twice = correct(correct([], 'Masters graph vocabulary', 'Only the basics'), 'Only the basics', 'Most of it');
  const merged = `${note}- Only the basics\n- Most of it\n`;
  assert.deepEqual(texts(knownLines(merged, twice)), ['Mixes up BFS and DFS', 'Most of it']);
  const asked = guidance(merged, correct(twice, 'Most of it', null));
  assert.doesNotMatch(asked, /vocabulary|basics|Most of it/);
  assert.match(asked, /Mixes up BFS and DFS/);
});

test('going back to an earlier wording brings it back, and it can still be forgotten', () => {
  for (const [a, b] of [['Mixes up BFS and DFS', 'Knows both now'], ['Mixes up BFS and DFS.', 'mixes up BFS and DFS'], ['Still mixes up BFS and DFS', 'mixes up BFS and DFS']]) {
    const back = correct(correct([], a, b), b, a);
    assert.deepEqual(texts(knownLines(`- ${a}\n`, back)), [a]);
    assert.ok(guidance(`- ${a}\n`, back).includes(a));
    assert.deepEqual(knownLines(`- ${a}\n- ${b}\n`, correct(back, a, null)).filter((l) => l.text === a), []);
  }
});

test('a correction survives the cut of a long note', () => {
  const asked = guidance(`- ${'x'.repeat(2000)}`, correct([], 'Weak on trees', 'Fine with trees now'), 1500);
  assert.match(asked, /Fine with trees now/);
  assert.ok(asked.length < 1600);
});

test('a note without corrections is asked as it is', () => {
  assert.equal(guidance(note, []), note);
});

test('the student reads what the assistant knows and corrects it, and the next request says so', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const { createStore } = await import('../server/store');
  const data = mkdtempSync(join(tmpdir(), 'tiwi-knows-'));
  t.after(() => rmSync(data, { recursive: true, force: true }));
  const library = createLibrary(data);
  library.saveSettings({ step: 'done', exams: [{ id: 'c1', code: '', title: 'Algorithms', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'en', links: [], folders: [] }] });
  library.saveOutline('c1', { chapters: [{ id: 'ch1', title: 'Graphs', description: '', files: [], include: true }], examFiles: [] });
  library.saveChapter('c1', { id: 'ch1', courseId: 'c1', num: 1, title: 'Graphs', sources: [], summary: '', sections: [{ id: 's1', title: 'BFS', markdown: 'text', keyPoints: [] }], glossary: [], flashcards: [], quiz: [], exercises: [] }, []);
  createStore(data).setNote('c1:ch1', note);
  const asked: { system?: string; prompt: string }[] = [];
  const api = createApi(data, { run: async (ask) => (asked.push(ask), 'ok') });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();

  const before = await call('/api/learner');
  assert.deepEqual(before.courses.map((c: { title: string }) => c.title), ['Algorithms']);
  assert.deepEqual(texts(before.courses[0].chapters[0].lines), ['Mixes up BFS and DFS', 'Masters graph vocabulary']);

  const after = await call('/api/learner/correct', { key: 'c1:ch1', was: 'Mixes up BFS and DFS', now: null });
  assert.deepEqual(texts(after.courses[0].chapters[0].lines), ['Masters graph vocabulary']);

  await call('/api/chat', { mode: 'coach', ref: { courseId: 'c1', chapterId: 'ch1' }, message: 'Help', history: [] });
  assert.doesNotMatch(asked.at(-1)!.system!, /Mixes up BFS and DFS/);
  assert.equal(createStore(data).note('c1:ch1'), '- Masters graph vocabulary\n');

  await call('/api/learner/correct', { key: 'c1:ch1', was: 'Masters graph vocabulary', now: 'Only the basics' });
  const history = [{ who: 'coach', text: 'Noted. You said: **Mixes up BFS and DFS**. Go on.' }, { who: 'me', text: 'What is a queue?' }];
  for (const ref of [undefined, { courseId: 'c1', chapterId: 'ch1' }]) {
    await call('/api/chat', { mode: 'coach', ref, message: 'Help', history });
    const { system, prompt } = asked.at(-1)!;
    assert.doesNotMatch(prompt, /Mixes up/);
    assert.match(prompt, /What is a queue\?/);
    if (ref) assert.match(system!, /Only the basics/);
    else assert.doesNotMatch(system!, /Only the basics/);
  }
});

test('the note is asked for in the language of the student, who reads it', async () => {
  const { noteAsk } = await import('../server/prompts');
  assert.match(noteAsk('', 'Question: Qu’est-ce qu’un graphe ?').system, /language of the question/);
});
