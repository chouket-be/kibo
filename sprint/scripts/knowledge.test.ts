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

test('a corrected line replaces the old one, and the request says to trust the student', () => {
  const fixes = correct([], 'Mixes up BFS and DFS', 'I know the difference now');
  assert.deepEqual(texts(knownLines(note, fixes)), ['Masters graph vocabulary', 'I know the difference now']);
  const asked = guidance(note, fixes);
  assert.doesNotMatch(asked.split('\n\n')[0], /Mixes up/);
  assert.match(asked, /trust this over the note:\n- I know the difference now/);
});

test('a forgotten line is gone and is not to come back, even when the note repeats it', () => {
  const fixes = correct([], 'Mixes up BFS and DFS', null);
  assert.deepEqual(texts(knownLines(note, fixes)), ['Masters graph vocabulary']);
  assert.match(guidance(note, fixes), /do not bring it back:\n- Mixes up BFS and DFS/);
});

test('correcting a correction keeps one entry', () => {
  const fixes = correct(correct([], 'Masters graph vocabulary', 'Only the basics'), 'Only the basics', 'Most of it');
  assert.deepEqual(fixes, [{ was: 'Masters graph vocabulary', now: 'Most of it' }]);
});

test('a note without corrections is asked as it is', () => {
  assert.equal(guidance(note, []), note);
});

test('the student reads what the assistant knows and corrects it, and the next request says so', async (t) => {
  const { createApi } = await import('../server/api');
  const { createLibrary } = await import('../server/library');
  const { createStore } = await import('../server/store');
  const data = mkdtempSync(join(tmpdir(), 'kibo-knows-'));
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
  assert.match(asked.at(-1)!.system!, /do not bring it back:\n- Mixes up BFS and DFS/);
});

test('the note is asked for in the language of the student, who reads it', async () => {
  const { noteAsk } = await import('../server/prompts');
  assert.match(noteAsk('', 'Question: Qu’est-ce qu’un graphe ?').system, /language of the question/);
});
