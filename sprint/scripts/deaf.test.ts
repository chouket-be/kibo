import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Ask } from '../server/agents/types';
import { createLibrary } from '../server/library';
import { createPreparer } from '../server/prepare';

const dir = mkdtempSync(join(tmpdir(), 'sprint-deaf-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('a recording nobody can hear is named, and the chapter is written from the rest', async () => {
  const lib = createLibrary(dir);
  lib.saveSettings({ exams: [{ id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  const text = lib.addSource('c1', 'notes.txt', Buffer.from('des notes'), 'upload')!;
  const sound = lib.addSource('c1', 'cours.mp3', Buffer.from('du son'), 'upload')!;
  lib.saveOutline('c1', { chapters: [{ id: 'ch01', title: 'Un', description: '', files: [text.id, sound.id], include: true }], examFiles: [] });
  const asked: Ask[] = [];
  const run = async (ask: Ask) => {
    asked.push(ask);
    return { title: 'x', summary: 's', estimatedMinutes: 30, sections: [{ title: 'a', markdown: 'm', keyPoints: [] }], glossary: [], flashcards: [{ q: 'q', a: 'a' }], quiz: [{ q: 'q', options: ['a', 'b'], answer: 0, explain: '' }], exercises: [] };
  };
  let gemini = false;
  const preparer = createPreparer(lib, run, join(dir, 'work'), () => {}, undefined, async () => gemini);
  const prepare = async () => {
    preparer.start();
    for (let i = 0; i < 200 && preparer.state().running; i++) await new Promise((r) => setTimeout(r, 10));
  };
  await prepare();
  assert.equal(preparer.state().running, false);
  assert.equal(asked.length, 1, 'written once, not again and again');
  assert.deepEqual(preparer.missing(), []);
  assert.ok(lib.hasChapter('c1', 'ch01'), JSON.stringify(preparer.state().errors));
  assert.ok(asked.every((a) => !a.files?.length));
  assert.match(preparer.state().warnings.join(' '), /cours\.mp3.*pas été écouté/);
  assert.equal(lib.text('c1', sound.id), null);
  // A Gemini account is connected: the recording is now wanted
  gemini = true;
  await prepare();
  assert.ok(preparer.state().errors.length || asked.some((a) => a.files?.length), 'the recording is tried once someone can hear it');
});
