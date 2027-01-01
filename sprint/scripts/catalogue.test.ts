import assert from 'node:assert/strict';
import fs, { mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLibrary } from '../server/library';

test('catalogue reads each of 50 chapter files once and keeps outline order and repeat entries', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-catalogue-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const lib = createLibrary(dir);
  const exam = { id: 'course', code: 'C', title: 'Course', date: '', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'en' as const, links: [], folders: [] };
  const ids = Array.from({ length: 50 }, (_, i) => `ch${i + 1}`);
  ids.forEach((id, i) => lib.saveChapter(exam.id, { id, title: id, courseId: exam.id, num: i + 1, sources: [], summary: '', sections: [], glossary: [], flashcards: [], quiz: [], exercises: [] }, []));
  const planned = ['ch50', 'missing', 'ch1', 'ch50', ...ids.slice(1, 49)];
  lib.saveOutline(exam.id, { chapters: planned.map((id) => ({ id, title: id, description: '', files: [], include: true })), examFiles: [] });

  const original = fs.readFileSync;
  let reads = 0;
  const read = t.mock.method(fs, 'readFileSync', (...args: Parameters<typeof original>) => {
    if (typeof args[0] === 'string' && args[0].startsWith(join(dir, 'courses', exam.id, 'chapters')) && args[0].endsWith('.json')) reads++;
    return original(...args);
  });
  syncBuiltinESMExports();
  try {
    const result = lib.courseMeta(exam);
    assert.deepEqual(result.chapters.map(({ id, num }) => [id, num]), [['ch50', 1], ['ch1', 3], ['ch50', 4], ...ids.slice(1, 49).map((id, i) => [id, i + 5])]);
    assert.equal(reads, 50);
  } finally {
    read.mock.restore();
    syncBuiltinESMExports();
  }
});
