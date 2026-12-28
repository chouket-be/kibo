import assert from 'node:assert/strict';
import { extractJsonPayload, validateImportJson } from '../src/utils/importValidation';

let n = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    n++;
  } catch (err) {
    console.error('FAIL', name, (err as Error).message);
    process.exitCode = 1;
  }
};

const sampleChapter = {
  kind: 'chapter-bundle',
  courseId: 'cs101',
  chapter: {
    id: 'ch01',
    courseId: 'cs101',
    num: 1,
    title: 'Graphs',
    sources: ['Lecture 1.pdf'],
    summary: 'Intro to graphs',
    sections: [{ id: 's1', title: 'Basics', markdown: 'A graph $G = (V, E)$.' }],
    glossary: [{ id: 'g1', term: 'Vertex', def: 'A node.' }],
    flashcards: [{ id: 'fc1', q: 'What is $|V|$?', a: 'Number of vertices.' }],
    quiz: [{ id: 'q1', type: 'mcq', q: 'Pick 0', options: ['A', 'B'], answer: 0, explain: 'A is right.' }],
    exercises: [{ id: 'ex1', title: 'Ex 1', source: 'TD1', difficulty: 'easy', statement: '...', hints: [], solution: '...' }],
  },
};

test('extracts JSON from markdown code fence', () => {
  const wrapped = `Sure! Here is your bundle:\n\n\`\`\`json\n${JSON.stringify(sampleChapter, null, 2)}\n\`\`\`\n\nGood luck!`;
  const res = validateImportJson(wrapped);
  assert.equal(res.ok, true);
});

test('extracts JSON surrounded by prose without fences', () => {
  const wrapped = `Here is the output: ${JSON.stringify(sampleChapter)} Let me know if you need more.`;
  const extracted = extractJsonPayload(wrapped);
  assert.ok(extracted.startsWith('{') && extracted.endsWith('}'));
  const res = validateImportJson(wrapped);
  assert.equal(res.ok, true);
});

test('rejects __proto__ keys inside fenced JSON', () => {
  const evil = '```json\n{"kind":"chapter-bundle","courseId":"cs101","chapter":{"__proto__":{"polluted":true}}}\n```';
  const res = validateImportJson(evil);
  assert.equal(res.ok, false);
  if (!res.ok) assert.ok(res.errors.some((e) => e.includes('forbidden keys')));
});

test('rejects unbalanced math delimiters', () => {
  const bad = JSON.parse(JSON.stringify(sampleChapter));
  bad.chapter.sections[0].markdown = 'Broken math $x + y';
  const res = validateImportJson(JSON.stringify(bad));
  assert.equal(res.ok, false);
  if (!res.ok) assert.ok(res.errors.some((e) => e.includes('Unbalanced $')));
});

console.log(`${n} import tests passed`);
