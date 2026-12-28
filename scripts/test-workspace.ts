import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { applyTermImport, chooseCatalog, fingerprint, lostContent, serializeCatalog, type Catalog, type StoredCatalog } from '../src/store/catalog';
import { TERM_CONFIG } from '../src/term.config';
import type { CourseMeta } from '../src/types/course';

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
const course = (id: string, chapters = COURSES[0].chapters): CourseMeta => ({
  ...COURSES[0], id, code: id.toUpperCase(), chapters: chapters.map((ch) => ({ ...ch, courseId: id })),
});
const personalSchedule = { commuteMin: 20, dayStart: '08:00', dayEnd: '20:00', busyEvents: [] };
const desk: Catalog = {
  term: { ...TERM_CONFIG, storageKey: 'kibo:mine:v1', personalSchedule }, courses: [course('algo'), course('nets')], isCustom: true,
};
const stored = (extra: Partial<StoredCatalog>, courses = desk.courses): StoredCatalog => ({ term: desk.term, courses, updatedAt: 1, ...extra });

test('the workspace file is the reference, even with the same progress key', () => {
  const agent = serializeCatalog({ term: desk.term, courses: [...desk.courses, course('db')] });
  for (const saved of [stored({}), stored({ pending: false, base: 'old' })]) {
    const got = chooseCatalog(saved, agent);
    assert.deepEqual([got.courses.length, got.status], [3, 'ok']);
  }
});

test('changes that never reached the file survive a restart; two versions are for the student to settle', () => {
  const file = serializeCatalog({ term: desk.term, courses: [course('algo')] });
  const same = chooseCatalog(stored({ pending: true, base: fingerprint(file) }), file);
  assert.deepEqual([same.courses.length, same.status], [2, 'unwritten']);
  const both = chooseCatalog(stored({ pending: true, base: 'another version' }), file);
  assert.deepEqual([both.courses.length, both.status], [2, 'conflict']);
  // Copies saved outside the desktop app by an older version never reached a file.
  assert.equal(chooseCatalog(stored({}), file, false).status, 'conflict');
});

test('changes waiting in the browser are remembered while the file cannot be read', () => {
  const got = chooseCatalog(stored({ pending: true, base: 'x' }), '{broken');
  assert.ok(got.errors.length > 0);
  assert.deepEqual([got.courses.length, got.pending], [2, true]);
  assert.equal(chooseCatalog(stored({ pending: false }), '{broken').pending, false);
});

test('updating known courses keeps the progress key and the timetable', () => {
  const next = applyTermImport(desk, { storageKey: 'kibo-spring-2027:v1', sessionTitle: 'New title' }, [course('algo'), course('nets')]);
  assert.deepEqual([next.term.storageKey, next.term.sessionTitle], ['kibo:mine:v1', 'New title']);
  assert.deepEqual(next.term.personalSchedule, personalSchedule);
  const first = applyTermImport({ ...desk, courses: [] }, { storageKey: 'other' }, [course('algo')]);
  assert.equal(first.term.storageKey, 'kibo:mine:v1');
});

test('unrelated courses start a new term with its own key, without the old timetable', () => {
  const next = applyTermImport(desk, { storageKey: 'kibo:autumn:v1' }, [course('law')]);
  assert.deepEqual([next.term.storageKey, next.term.personalSchedule], ['kibo:autumn:v1', undefined]);
  const fromSample = applyTermImport({ ...desk, isCustom: false }, { storageKey: 'kibo:x:v1' }, [course('algo')]);
  assert.equal(fromSample.term.storageKey, 'kibo:x:v1');
});

test('missing courses and missing written chapters are both reported; the sample is no loss', () => {
  const lost = lostContent(desk, [course('algo', [])]);
  assert.deepEqual([lost.courses.map((c) => c.id), lost.chapters.map((x) => [x.course.id, x.count])], [['nets'], [['algo', 3]]]);
  const none = lostContent(desk, [...desk.courses, course('db')]);
  assert.deepEqual([none.courses, none.chapters], [[], []]);
  assert.deepEqual(lostContent({ ...desk, isCustom: false }, []).courses, []);
});

console.log(`${n} workspace tests passed`);
