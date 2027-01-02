import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { applyCourses } from '../src/setup-courses';
import type { Ask } from '../server/agents/types';
import { createCoach } from '../server/coach';
import { pageFiles } from '../server/extra-routes';
import { createStore } from '../server/store';

const dir = mkdtempSync(join(tmpdir(), 'sprint-seams-'));
after(() => rmSync(dir, { recursive: true, force: true }));
mkdirSync(join(dir, 'summaries'));
const store = createStore(join(dir, 'data'));
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]);

test('only pages that were really received are shown to the marker', () => {
  const { id } = store.saveImage(PNG)!;
  assert.deepEqual(pageFiles(store, [id, '../settings.json', 'absent.png', 7]), [{ path: store.file(join('images', id)) }]);
  assert.equal(pageFiles(store, undefined), undefined);
  assert.equal(pageFiles(store, []), undefined);
});

test('the marker sees the pages, and nothing changes without them', async () => {
  store.writeJson('exercises.json', { e1: { id: 'e1', courseId: 'c1', chapterId: 'ch1', question: 'Q', criteria: [{ text: 'c', points: 1 }], modelAnswer: 'm', points: 1, kind: 'explanation', hints: [], served: true, helped: false } });
  const asks: Ask[] = [];
  const coach = createCoach(store, async (ask) => (asks.push(ask), ask.schema ? { awarded: [{ points: 1, comment: '' }], mistake: 'none', feedback: '', sectionId: '' } : 'note'), join(dir, 'summaries'));
  library();
  await coach.grade('e1', 'words');
  assert.equal('files' in asks.find((a) => a.schema)!, false);
  asks.length = 0;
  await coach.grade('e1', 'words', undefined, [{ path: '/p.png' }]);
  assert.deepEqual(asks.find((a) => a.schema)!.files, [{ path: '/p.png' }]);
});

test('an incomplete mark tells the student how to retry in their language', async () => {
  const id = 'incomplete-grade';
  store.writeJson('exercises.json', { [id]: { id, courseId: 'c1', chapterId: 'ch1', question: 'Q', criteria: [{ text: 'c', points: 1 }], modelAnswer: 'm', points: 1, kind: 'explanation', hints: [], served: true, helped: false } });
  library();
  const coach = createCoach(store, async () => ({ awarded: [], mistake: '', feedback: '', sectionId: '' }), join(dir, 'summaries'));
  await assert.rejects(coach.grade(id, 'my answer', undefined, undefined, 'fr'), /correction.*incomplète.*Réessaie/i);
  await assert.rejects(coach.grade(id, 'my answer', undefined, undefined, 'en'), /marking.*incomplete.*submit again/i);
});

test('a style of the course rewrites its summary, no style keeps the one already written', async () => {
  const asks: Ask[] = [];
  const run = async (ask: Ask) => (asks.push(ask), `text ${asks.length}`);
  library();
  const ref = { courseId: 'c1', chapterId: 'ch1' };
  const plain = createCoach(store, run, join(dir, 'summaries'));
  assert.equal(await plain.summary(ref), 'text 1');
  assert.equal(await createCoach(store, run, join(dir, 'summaries'), () => '').summary(ref), 'text 1');
  const styled = createCoach(store, run, join(dir, 'summaries'), () => 'Shorter.');
  assert.equal(await styled.summary(ref), 'text 2');
  assert.ok(asks[1].system.endsWith('Shorter.'));
  assert.ok(asks[1].system.startsWith(asks[0].system));
});

/** One course with one chapter, as the window would have it. */
function library() {
  applyCourses(
    [{ id: 'c1', code: 'C1', title: 'Droit', shortTitle: 'Droit', language: 'fr', exam: { dateIso: '2027-01-10T09:00', format: 'Written', durationLabel: '2 h' }, chapters: [{ id: 'ch1', courseId: 'c1', num: 1, title: 'Un', sections: [{ id: 's1', title: 'a', markdown: 'm', keyPoints: [] }], exercises: [], quiz: [], flashcards: [], glossary: [] }] }] as never,
    { day: { start: '09:30', end: '21:30' }, periodStart: '2026-12-30' },
  );
}
