import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AssistedMock } from '../src/exercises/AssistedMock';
import { CourseProvider } from '../src/store/courseStore';
import { StudyProvider } from '../src/store/useStudyStore';
import type { CourseMeta } from '../src/types/course';
import { examInProgress } from '../src/utils/examInProgress';
import type { Mark, PublicExercise } from '../src/exercises/types';
import { answerText, acceptPageRead, emptyDraft, excludeUnreadablePage, readAnswerPages, restoreDraft } from '../src/exercises/answerDraft';
import { amendMockDraft, keepMock, markMock, mockPageWork, prepareMock, type MockSubmission } from '../src/session/timedMock';

const now = 1_800_000_000_000;
const course: CourseMeta = {
  id: 'synthetic', code: 'S', title: 'Synthetic course', shortTitle: 'Course', professor: '',
  colorVar: '', softColorVar: '', chapters: [], professorAdviceMarkdown: '', plannedChapters: [],
  exam: { dateIso: '', dateLabel: '', timeLabel: '', durationLabel: '1h', format: 'Written', room: '', conditions: '', weightSummary: '' },
};
const questions: PublicExercise[] = ['q1', 'q2'].map((id) => ({
  id, courseId: course.id, chapterId: 'ch', kind: 'explanation', question: `Question ${id}`, points: 2, hints: [],
}));
const mark: Mark = {
  id: 'q1', score: 0.5, got: 1, points: 2, help: false, mistake: '', feedback: 'Synthetic feedback',
  sectionId: 'q1', criteria: [], modelAnswer: 'Example answer',
};
const base = { questions, since: now - 60_000, endsAt: now + 60_000, answers: {}, sheets: {}, drafts: {}, visited: [0], at: 0 };

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

function renderExam(exam: unknown) {
  const localStorage = memoryStorage();
  examInProgress('assisted', course.id, localStorage).save(exam);
  const globals = { localStorage, window: {} };
  const originals = Object.keys(globals).map((key) => ({ key, descriptor: Object.getOwnPropertyDescriptor(globalThis, key) }));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
  const previousNow = Date.now;
  try {
    Date.now = () => now;
    return renderToStaticMarkup(createElement(CourseProvider, {
      children: createElement(StudyProvider, { children: createElement(AssistedMock, { course }) }) as ReactElement,
    }));
  } finally {
    Date.now = previousNow;
    for (const { key, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const copy = { q1: { answer: 'Submitted original' }, q2: { answer: 'Submitted second answer' } };

test('reopens an early submission with no marks as a frozen copy with explicit retry', () => {
  const html = renderExam({ ...base, answers: { q1: 'Stale editable answer' }, submission: { copy, marks: [], run: 'first' } });
  assert.match(html, /Submitted original/);
  assert.match(html, /Submitted second answer/);
  assert.match(html, /Try again/);
  assert.doesNotMatch(html, /<textarea|Finish and mark|Stale editable answer/);
});

test('a reopened partial result uses the submitted answers, not the editable draft', () => {
  const html = renderExam({ ...base, answers: { q1: 'Stale editable answer' }, submission: { copy, marks: [mark], run: 'first' } });
  assert.match(html, /Synthetic feedback/);
  assert.match(html, /Submitted original/);
  assert.match(html, /Submitted second answer/);
  assert.match(html, /Try again/);
  assert.doesNotMatch(html, /<textarea|Stale editable answer/);
});

test('an expired exam restores deposited photographs and offers reading but not edits', () => {
  const html = renderExam({ ...base, endsAt: now, drafts: { q1: { typed: 'Frozen answer', pageIds: ['photo-1'], read: {} } } });
  assert.match(html, /\/api\/pages\/image\/photo-1/);
  assert.match(html, /Frozen answer/);
  assert.match(html, /<button[^>]*>Read my page<\/button>/i);
  assert.doesNotMatch(html, /<textarea|type="file"|Remove/);
});

test('finishing waits for deposited pages; a completed read belongs in the frozen copy', () => {
  const draft = { ...emptyDraft, typed: 'Typed', pageIds: ['photo'] };
  const reread = restoreDraft(JSON.parse(JSON.stringify(draft)));
  assert.deepEqual(prepareMock(questions, {}, {}, { q1: reread }), { unread: 0 });
  const read = acceptPageRead(reread, ['photo'], ['[Drawing: a graph]']);
  assert.equal(answerText(read), '[Drawing: a graph]\n\nTyped');
  assert.deepEqual(prepareMock(questions, {}, {}, { q1: read }), {
    copy: { q1: { answer: '[Drawing: a graph]\n\nTyped', pages: ['photo'] }, q2: { answer: '-' } },
  });
  const removed = { ...draft, pageIds: [] };
  assert.equal(acceptPageRead(removed, ['photo'], ['Discarded']), removed);
  assert.deepEqual(prepareMock(questions, {}, {}, { q1: acceptPageRead(draft, ['photo'], []) }), { unread: 0 });
});

test('an OCR result begun before the deadline is accepted after it, but further edits are not', () => {
  const mock = { ...base, endsAt: now, drafts: { q1: { ...emptyDraft, pageIds: ['photo'] } } };
  const lastEdit = (draft: typeof emptyDraft) => ({ ...draft, typed: 'At the last moment' });
  assert.equal(amendMockDraft(mock, 'q1', lastEdit, 'edit', 60, now - 1)?.typed, 'At the last moment');
  assert.equal(amendMockDraft(mock, 'q1', lastEdit, 'edit', 60, now), undefined);
  const completed = amendMockDraft(mock, 'q1', (draft) => acceptPageRead(draft, ['photo'], ['Handwritten solution']), 'read', 60, now + 100);
  assert.ok(completed);
  assert.equal(answerText(completed), 'Handwritten solution');
  assert.equal(amendMockDraft({ ...mock, submission: { copy, marks: [], run: 'newer' } }, 'q1', lastEdit, 'read', 60, now + 100), undefined);
});

test('expired unreadable photos can be explicitly excluded without unlocking text or other pages', async () => {
  const draft = { ...emptyDraft, typed: 'Frozen answer', pageIds: ['bad', 'other', 'legible'] };
  const ids = ['bad', 'other', 'legible'];
  const texts = await readAnswerPages(ids, async (id) => {
    if (id === 'other') throw new Error('Photo unavailable');
    return id === 'bad' ? '[?] [?]\n[?]' : 'Read correctly';
  });
  const failed = acceptPageRead(draft, ids, texts);
  const mock = { ...base, endsAt: now, drafts: { q1: failed } };
  const html = renderExam(mock);
  assert.match(html, /Exclude this unreadable page/);
  assert.equal(html.match(/Exclude this unreadable page/g)?.length, 2);
  assert.doesNotMatch(html, /\[\?\]/);
  assert.equal(amendMockDraft(mock, 'q1', (d) => excludeUnreadablePage(d, 'bad', true), 'exclude', 60, now - 1), undefined);
  assert.equal(amendMockDraft(mock, 'q1', (d) => excludeUnreadablePage(d, 'legible', true), 'exclude', 60, now), undefined);
  assert.equal(amendMockDraft(mock, 'q1', (d) => excludeUnreadablePage(d, 'bad', false), 'exclude', 60, now), undefined);
  const retained = amendMockDraft(mock, 'q1', (d) => excludeUnreadablePage(d, 'bad', true), 'exclude', 60, now);
  assert.ok(retained);
  assert.deepEqual(prepareMock(questions, {}, {}, { q1: retained }), { unread: 0 });
  assert.equal(acceptPageRead(retained, ['bad'], ['Late, ignored']), retained);
  assert.deepEqual(prepareMock(questions, {}, {}, { q1: acceptPageRead(retained, ['other'], ['Second photo']) }), {
    copy: { q1: { answer: 'Second photo\n\nRead correctly\n\nFrozen answer' }, q2: { answer: '-' } },
  });
});

test('an in-flight upload on another question blocks submission and its pre-deadline batch survives expiry', () => {
  const work = mockPageWork(() => {});
  const sent = work.begin('first', 'q2');
  const sheets = {};
  assert.equal(work.pending('first', 'q1'), false);
  assert.equal(work.pending('next'), false);
  assert.deepEqual(prepareMock(questions, {}, sheets, {}, work.pending('first')), { pending: true });
  const held = { ...base, endsAt: now, drafts: {} };
  const add = (d: typeof emptyDraft) => ({ ...d, pageIds: ['first-photo', 'second-photo'] });
  const accepted = amendMockDraft(held, 'q2', add, { uploadStartedAt: now - 1 }, 60, now + 1);
  assert.ok(accepted);
  assert.equal(amendMockDraft(held, 'q2', add, { uploadStartedAt: now }, 60, now + 1), undefined);
  assert.equal(amendMockDraft({ ...held, submission: { copy, marks: [], run: 'newer' } }, 'q2', add, { uploadStartedAt: now - 1 }, 60, now + 1), undefined);
  sent();
  assert.deepEqual(prepareMock(questions, {}, sheets, { q2: accepted }, work.pending('first')), { unread: 1 });
  const readingDone = work.begin('first', 'q2');
  const reading = acceptPageRead(accepted, accepted.pageIds, ['[Drawing: a graph]', '']);
  const verified = excludeUnreadablePage(reading, 'second-photo', true);
  assert.deepEqual(prepareMock(questions, {}, sheets, { q2: verified }, work.pending('first')), { pending: true });
  readingDone();
  assert.deepEqual(prepareMock(questions, {}, sheets, { q2: verified }, work.pending('first')), {
    copy: { q1: { answer: '-' }, q2: { answer: '[Drawing: a graph]', pages: ['first-photo'] } },
  });
});

test('only what the student left on the sheet goes to the marker', async () => {
  const sent: string[] = [];
  const marking = (copy: MockSubmission['copy']) => markMock(questions, { copy, marks: [], run: 'r' }, {
    active: () => true,
    request: async (q) => { sent.push(q.id); return { ...mark, id: q.id }; },
    save: async () => true,
    error: (error) => { throw error; },
  });
  await marking({ q1: { answer: '-' }, q2: { answer: '-', pages: ['photo-1'] } });
  assert.deepEqual(sent, ['q2'], 'a drawing without text is an answer');
  sent.length = 0;
  await marking({ q1: { answer: '-' }, q2: { answer: '-' } });
  assert.deepEqual(sent, []);
});

test('a blank counts in the total as not attempted, and asks for no retry', () => {
  const html = renderExam({ ...base, submission: { copy: { q1: copy.q1, q2: { answer: '-' } }, marks: [mark], run: 'first' } });
  assert.match(html, /1 \/ 4 pt/);
  assert.match(html, /Not attempted/);
  assert.match(html, /Start another mock exam/);
  assert.doesNotMatch(html, /not marked yet|Try again/);
});

test('an entirely blank exam has its report without any marking', () => {
  const html = renderExam({ ...base, submission: { copy: { q1: { answer: '-' }, q2: { answer: '-' } }, marks: [], run: 'first' } });
  assert.match(html, /0 \/ 4 pt/);
  assert.doesNotMatch(html, /not marked yet|Try again/);
});

test('a blank marked by the previous version is counted once', () => {
  const zero = { ...mark, id: 'q2', got: 0, score: 0 };
  const html = renderExam({ ...base, submission: { copy: { q1: copy.q1, q2: { answer: '-' } }, marks: [mark, zero], run: 'first' } });
  assert.match(html, /1 \/ 4 pt/);
  assert.doesNotMatch(html, /Not attempted/);
});

test('quota keeps the newest in-memory draft and lets it be frozen and marked without storage', async (t) => {
  // Node's Web Locks can leave the lock held when the write callback throws.
  if ('navigator' in globalThis) t.mock.getter(globalThis, 'navigator', () => undefined);
  const storage = memoryStorage();
  const store = examInProgress<typeof base & { revision?: string; submission?: MockSubmission }>('assisted', course.id, storage);
  store.save(base);
  let quota = true;
  const set = storage.setItem;
  storage.setItem = (key, value) => {
    if (quota) throw new DOMException('Full', 'QuotaExceededError');
    set(key, value);
  };
  const statuses: string[] = [];
  let revision = 0;
  const state = keepMock(store, () => `${++revision}`, () => {}, (status) => statuses.push(status));
  const first = state.current()!;
  const save = state.keep(first, { ...first, drafts: { q1: { ...emptyDraft, typed: 'First keystrokes' } } });
  const later = state.current()!;
  assert.equal(await state.keep(later, { ...later, drafts: { q1: { ...emptyDraft, typed: 'Latest unsaved answer' } } }), true);
  assert.equal(await save, true);
  state.sync();
  const latest = state.current()!;
  assert.deepEqual(store.load(), base);
  assert.ok(statuses.includes('unavailable'));
  const prepared = prepareMock(questions, latest.answers, latest.sheets, latest.drafts);
  assert.ok('copy' in prepared);
  assert.equal(await state.keep(latest, { ...latest, submission: { copy: prepared.copy, marks: [], run: 'local' } }, 'deferred'), true);
  assert.equal(state.synced(), true);
  assert.equal(state.current()?.submission?.copy.q1.answer, 'Latest unsaved answer');
  const frozen = state.current()?.submission;
  assert.ok(frozen);
  const sent: string[] = [];
  await markMock(questions, frozen, {
    active: () => state.synced(),
    request: async (q, { answer }) => {
      sent.push(answer);
      return { ...mark, id: q.id };
    },
    save: async (result) => {
      const current = state.current()!;
      assert.ok(current.submission);
      return state.keep(current, { ...current, submission: { ...current.submission, marks: [...current.submission.marks, result] } }, 'deferred');
    },
    error: (error) => { throw error; },
  });
  assert.deepEqual(sent, ['Latest unsaved answer'], 'the blank question is not sent to the marker');
  assert.deepEqual(state.current()?.submission?.marks.map((m) => m.id), ['q1']);
  assert.deepEqual(store.load(), base);
  quota = false;
  const local = state.current()!;
  assert.equal(await state.keep(local, local, 'deferred'), true);
  assert.equal(store.load()?.submission?.copy.q1.answer, 'Latest unsaved answer');
  assert.equal(statuses.at(-1), 'saved');
});

test('a concurrent revision blocks freezing a quota draft and keeps both copies intact', async (t) => {
  if ('navigator' in globalThis) t.mock.getter(globalThis, 'navigator', () => undefined);
  const storage = memoryStorage();
  const store = examInProgress<typeof base & { revision?: string }>('assisted', course.id, storage);
  store.save(base);
  const set = storage.setItem;
  storage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  const statuses: string[] = [];
  const state = keepMock(store, () => 'local', () => {}, (status) => statuses.push(status));
  const first = state.current()!;
  await state.keep(first, { ...first, answers: { q1: 'Unsaved answer' } });
  storage.setItem = set;
  const foreign = { ...base, revision: 'elsewhere', answers: { q1: 'Other tab answer' } };
  store.save(foreign);
  const dirty = state.current()!;
  assert.equal(await state.keep(dirty, { ...dirty, answers: { q1: 'Do not overwrite' } }, 'deferred'), false);
  assert.equal(state.synced(), false);
  assert.equal(state.current()?.answers.q1, 'Unsaved answer');
  assert.deepEqual(store.load(), foreign);
  assert.equal(statuses.at(-1), 'conflict');
});

test('a failed replacement keeps the old correction and a deferred generation cannot replace a concurrent revision', async (t) => {
  if ('navigator' in globalThis) t.mock.getter(globalThis, 'navigator', () => undefined);
  const storage = memoryStorage();
  const store = examInProgress<typeof base & { revision?: string; marks?: Mark[] }>('assisted', course.id, storage);
  const corrected = { ...base, marks: [mark], revision: 'marked' };
  store.save(corrected);
  const state = keepMock(store, () => 'generated', () => {}, () => {});
  const before = state.current()!;
  await assert.rejects(state.generate(before, async () => { throw new Error('Generation failed'); }), /Generation failed/);
  const next = { ...base, since: now };
  const set = storage.setItem;
  storage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  assert.equal(await state.generate(before, async () => next), false);
  assert.deepEqual(store.load(), corrected);
  assert.deepEqual(state.current(), corrected);
  storage.setItem = set;
  const { promise, resolve } = Promise.withResolvers<void>();
  const generated = state.generate(before, async () => {
    await promise;
    return next;
  });
  assert.deepEqual(state.current(), corrected);
  const concurrent = { ...corrected, revision: 'concurrent', marks: [{ ...mark, feedback: 'New feedback' }] };
  store.save(concurrent);
  resolve();
  assert.equal(await generated, false);
  assert.deepEqual(store.load(), concurrent);
  assert.deepEqual(state.current(), concurrent);
  assert.equal(await state.generate(state.current(), async () => next), true);
  assert.deepEqual(store.load(), { ...next, revision: 'generated' });
});

test('a late grading response cannot clear or overwrite a revised exam', async () => {
  const storage = memoryStorage();
  const oldTab = examInProgress<typeof base>('assisted', course.id, storage);
  const newTab = examInProgress<typeof base>('assisted', course.id, storage);
  await oldTab.replace(null, base);
  const pending = oldTab.load();
  assert.ok(pending);
  const revised = { ...base, answers: { q1: 'Newer answer' } };
  assert.equal(await newTab.replace(newTab.load(), revised), 'saved');
  assert.equal(await oldTab.replace(pending, null), 'conflict');
  assert.equal(await oldTab.replace(pending, { ...base, answers: { q1: 'Late answer' } }), 'conflict');
  assert.deepEqual(newTab.load(), revised);
});

test('marking uses the frozen copy; a superseded run cannot publish a deferred result', async () => {
  const attempts: string[] = [];
  const saved: Mark[] = [];
  let release!: (value: Mark) => void;
  const pending = new Promise<Mark>((resolve) => { release = resolve; });
  let active = true;
  const grading = markMock(questions, { copy, marks: [], run: 'first' }, {
    active: () => active,
    request: (q, sent) => {
      attempts.push(`${q.id}:${sent.answer}`);
      return pending;
    },
    save: async (result) => { saved.push(result); return true; },
    error: (error) => { throw error; },
  });
  active = false;
  release(mark);
  await grading;
  assert.deepEqual(attempts, ['q1:Submitted original']);
  assert.deepEqual(saved, []);
});

test('an explicit retry sends only unmarked questions from the original copy', async () => {
  const attempts: string[] = [];
  const saved: Mark[] = [];
  const failed: string[] = [];
  await markMock(questions, { copy, marks: [mark], run: 'retry' }, {
    active: () => true,
    request: async (q, sent) => { attempts.push(`${q.id}:${sent.answer}`); throw new Error('Offline'); },
    save: async (result) => { saved.push(result); return true; },
    error: (error) => { failed.push((error as Error).message); },
  });
  assert.deepEqual(attempts, ['q2:Submitted second answer']);
  assert.deepEqual(saved, []);
  assert.deepEqual(failed, ['Offline']);
});
