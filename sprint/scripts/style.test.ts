import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Ask } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { createStore } from '../server/store';
import { createStyles, readStyle, styleNoteOf } from '../server/style';

const dir = mkdtempSync(join(tmpdir(), 'sprint-style-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function setup(name: string, reply: (ask: Ask) => unknown) {
  const data = join(dir, name), store = createStore(data), library = createLibrary(data);
  library.saveSettings({ step: 'done', exams: [{ id: 'c', code: 'C', title: 'Cours', date: '2027-01-15', time: '09:00', minutes: 60, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  const ids = ['ch1', 'ch2'];
  library.saveOutline('c', { chapters: ids.map((id) => ({ id, title: id, description: '', files: [], include: true })), examFiles: [] });
  ids.forEach((id, i) => library.saveChapter('c', { id, courseId: 'c', num: i + 1, title: id, sources: [], summary: '', estimatedMinutes: 30, sections: [{ id: 's1', title: 'T', markdown: `Texte de ${id}.\n\n*Source : cours.pdf p. 2*`, keyPoints: [] }], glossary: [], flashcards: [], quiz: [], exercises: [] }, []));
  const asked: Ask[] = [];
  const styles = createStyles(store, library, async (ask) => (asked.push(ask), reply(ask)));
  return { store, library, styles, asked };
}
const settled = () => new Promise((r) => setTimeout(r, 20));
const short = { sections: [{ id: 's1', markdown: 'Court.' }] };

test('a chapter is restyled beside the original, which keeps its source line and can be brought back', async () => {
  const { styles, library, asked, store } = setup('one', () => short);
  styles.apply('c', 'ch1', { density: -1, figures: 7 });
  await settled();
  assert.equal(styles.view('c', 'ch1').sections!.s1, 'Court.\n\n*Source : cours.pdf p. 2*');
  assert.equal(styles.view('c', 'ch2').sections, null);
  assert.equal(asked.length, 1);
  assert.match(asked[0].system!, /about half the words/);
  assert.match(library.courses()[0].chapters[0].sections[0].markdown, /Texte de ch1/);
  assert.match(styleNoteOf(store, 'c', 'ch1'), /half the words/);
  styles.restore('c', 'ch1');
  assert.equal(styles.view('c', 'ch1').sections, null);
  assert.equal(styleNoteOf(store, 'c', 'ch1'), '');
});

test('the whole course is written chapter by chapter; « as usual » asks nothing and removes it', async () => {
  const { styles, asked } = setup('course', () => short);
  styles.apply('c', undefined, { interactivity: 1 });
  await settled();
  assert.equal(asked.length, 2);
  assert.match(asked[0].system!, /kibo-reveal/);
  assert.ok(styles.view('c', 'ch2').sections);
  assert.equal(styles.view('c', 'ch2').job, null);
  styles.apply('c', undefined, {});
  assert.equal(asked.length, 2);
  assert.equal(styles.view('c', 'ch2').sections, null);
});

test('an incomplete answer keeps the original and says so; a chapter prepared again drops its old restyling', async () => {
  let reply: unknown = { sections: [] };
  const { styles, library } = setup('bad', () => reply);
  styles.apply('c', 'ch1', { complexity: 1 });
  await settled();
  assert.equal(styles.view('c', 'ch1').sections, null);
  assert.match(styles.view('c', 'ch1').job!.error!, /incomplet/);
  reply = short;
  styles.apply('c', 'ch1', { complexity: 1 });
  await settled();
  assert.ok(styles.view('c', 'ch1').sections);
  const ch = library.courses()[0].chapters[0];
  library.saveChapter('c', { ...ch, sections: [{ ...ch.sections[0], markdown: 'Nouveau texte.' }] }, []);
  assert.equal(styles.view('c', 'ch1').sections, null);
});

test('only the known levels are kept', () => {
  assert.deepEqual(readStyle({ density: 0, complexity: 'x', figures: 1, other: 1 }), { figures: 1 });
});
