import assert from 'node:assert/strict';
import { isValidStatePayload, onRequestGet, onRequestPut, parseSyncKey } from '../functions/api/sync';
import { mergeStates, reconcileTabs, stampChanges } from '../src/store/merge';
import { withDefaults } from '../src/store/state';
import { isSyncUnavailable } from '../src/store/useCloudSync';
import type { StudyPersistedState } from '../src/store/useStudyStore';

let n = 0;
const test = (name: string, f: () => void | Promise<void>) =>
  Promise.resolve()
    .then(f)
    .then(() => { n++; })
    .catch((e) => { console.error('FAIL', name, (e as Error).message); process.exitCode = 1; });
const empty: StudyPersistedState = {
  version: 1, updatedAt: 0, readSections: {}, quizResults: {}, exercisesDone: {}, sm2Cards: {}, dayFeedbacks: {}, dayModes: {}, exerciseGrades: {},
  activity: {}, dayPlans: {}, pins: {}, highlights: {}, chapterNotes: {}, stamps: {}, lastVisited: null, theme: 'light', focusMode: false, readingFont: 'sans',
  reading: { size: 100, width: 'normal', spacing: 'normal', stepped: true },
};
/** A change made at time `t`, as the store does it. */
const act = (s: StudyPersistedState, t: number, change: Partial<StudyPersistedState>) => stampChanges(s, { ...s, ...change, updatedAt: t }, t);
const quiz = (s: StudyPersistedState, t: number, key: string, correct: boolean) => act(s, t, { quizResults: { ...s.quizResults, [key]: { correct, attempts: 1, lastAnswered: t } } });
/** The result does not depend on the side that merges. */
const both = (a: StudyPersistedState, b: StudyPersistedState) => {
  const x = mergeStates(a, b).state, y = mergeStates(b, a).state;
  for (const f of ['readSections', 'quizResults', 'exerciseGrades', 'dayModes', 'pins', 'highlights', 'chapterNotes', 'activity', 'stamps'] as const) assert.deepEqual(x[f], y[f], f);
  return x;
};

const tasks: Promise<void>[] = [];
const run = (name: string, f: () => void | Promise<void>) => {
  tasks.push(test(name, f));
};

run('resuming a section preserves legacy progress and never marks it read', () => {
  const visit = { courseId: 'math', chapterId: 'limits', tab: 'study', label: 'Limits', timestamp: 1 };
  const old = withDefaults({ lastVisited: visit, readSections: { 'math:limits:first': true } });
  const latest = withDefaults({ ...old, lastVisited: { ...visit, section: 'second', timestamp: 2 } });
  const merged = both(old, latest);
  assert.equal(merged.lastVisited?.section, 'second');
  assert.deepEqual(merged.readSections, { 'math:limits:first': true });
  assert.equal(isValidStatePayload(merged), true);
});
run('a stale tab can combine different answers without reviving a deleted note', () => {
  const base = act(withDefaults({}), 1000, { chapterNotes: { n: { text: 'old', at: 1000 } } });
  const a = quiz(base, 2000, 'a', true);
  const b = act(quiz(base, 3000, 'b', false), 4000, { chapterNotes: {}, theme: 'dark' });
  const result = reconcileTabs(base, a, b);
  assert.equal(result.conflicts, 0);
  assert.deepEqual(result.state.quizResults, { ...a.quizResults, ...b.quizResults });
  assert.deepEqual(result.state.chapterNotes, {});
  assert.equal(result.state.theme, 'dark');
});
run('two automatic freezes from different bases never ask for a choice; manual plan edits are kept', () => {
  const day = '2027-01-01', id = `dayPlans|${day}`;
  const plan = (key: string, done = false, frozen = true) => ({ frozen, slots: [{ slot: 0, key, purpose: 'learn' as const, done }] });
  /** As `freezeDay` does it: `updatedAt` stays, so the entry gets no time of its own. */
  const freeze = (s: StudyPersistedState, key: string) => stampChanges(s, { ...s, dayPlans: { [day]: plan(key) } }, 5000);
  const edit = (s: StudyPersistedState, t: number, p: ReturnType<typeof plan>) => act(s, t, { dayPlans: { [day]: p } });
  const base = withDefaults({});
  // The other tab has newer unrelated work: the global time must not matter
  const a = freeze(base, 'math:a'), b = freeze(quiz(base, 3000, 'q', true), 'math:b');
  for (const [local, saved] of [[a, b], [b, a]]) {
    const result = reconcileTabs(base, local, saved);
    assert.equal(result.conflicts, 0);
    assert.deepEqual(result.state.dayPlans, saved.dayPlans, 'the plan already saved stays');
  }
  for (const manual of [edit(a, 2000, plan('math:a', true)), edit(a, 2000, plan('math:a', false, false))]) {
    for (const [local, saved] of [[manual, b], [b, manual]]) {
      const result = reconcileTabs(base, local, saved);
      assert.equal(result.conflicts, 0);
      assert.deepEqual(result.state.dayPlans, manual.dayPlans);
      assert.equal(result.state.stamps[id], 2000);
    }
  }
  // A time already in the baseline does not make a later freeze a manual edit
  const reopenedDay = edit(a, 2000, plan('math:a', false, false));
  assert.equal(reconcileTabs(reopenedDay, freeze(reopenedDay, 'math:b'), freeze(reopenedDay, 'math:c')).conflicts, 0);
  const mine = edit(a, 2000, plan('math:a', true)), theirs = edit(b, 4000, plan('math:b', true));
  for (const preferLocal of [false, true]) {
    const result = reconcileTabs(base, mine, theirs, preferLocal);
    assert.equal(result.conflicts, 1);
    assert.deepEqual(result.state.dayPlans, (preferLocal ? mine : theirs).dayPlans);
  }
});
run('competing answers require a choice and either choice keeps unrelated answers', () => {
  const base = withDefaults({});
  const a = quiz(quiz(base, 1000, 'a', true), 2000, 'same', true);
  const b = quiz(quiz(base, 3000, 'b', true), 4000, 'same', false);
  for (const local of [false, true]) {
    const result = reconcileTabs(base, a, b, local);
    assert.equal(result.conflicts, 1);
    assert.equal(result.state.quizResults.same.correct, local);
    assert.deepEqual(Object.keys(result.state.quizResults).sort(), ['a', 'b', 'same']);
  }
});
run('work done on two devices is kept', () => {
  const start = quiz(empty, 1000, 'q0', true);
  const m = both(quiz(start, 5000, 'laptop', true), act(quiz(start, 4000, 'phone', false), 4500, { readSections: { s1: true } }));
  assert.deepEqual(Object.keys(m.quizResults).sort(), ['laptop', 'phone', 'q0']); assert.equal(m.readSections.s1, true); assert.equal(m.updatedAt, 5000);
});
run('undoing a progress import holds against a device that already received it', () => {
  const mine = act(quiz(quiz(empty, 1000, 'q', true), 2000, 'only-mine', true), 2500, { readSections: { s: true } });
  const file = withDefaults({ ...quiz(quiz(empty, 500, 'q', false), 600, 'from-file', true) });
  const imported = stampChanges(mine, { ...file, updatedAt: 9000 }, 9000);
  const undone = stampChanges(imported, { ...mine, updatedAt: 9500 }, 9500);
  const m = both(undone, imported);
  assert.deepEqual(m.quizResults, mine.quizResults);
  assert.deepEqual(m.readSections, { s: true });
});
run('same question on both devices: the latest answer wins', () => {
  const m = both(quiz(empty, 5000, 'q', true), quiz(quiz(empty, 6000, 'q', false), 7000, 'other', true)); assert.equal(m.quizResults.q.correct, false);
});
run('a change without its own time: the latest wins, even from the device that worked less recently', () => {
  const start = act(empty, 1000, { readSections: { s: true }, dayModes: { d: 'normal' } });
  const a = act(start, 3000, { readSections: { s: false }, dayModes: { d: 'rest' } });
  const m = both(a, quiz(start, 9000, 'q', true)); assert.equal(m.readSections.s, false); assert.equal(m.dayModes.d, 'rest');
});
run('a removed highlight or grade does not come back, a newer one does', () => {
  const h = { sectionId: 's', start: 0, end: 4, quote: 'text', note: '', at: 1000 };
  const start = act(empty, 1000, { highlights: { h }, exerciseGrades: { e: { grade: 'failed', at: 1000 } } });
  const removed = act(start, 5000, { highlights: {}, exerciseGrades: {} });
  assert.deepEqual(both(removed, quiz(start, 9000, 'q', true)).highlights, {}); assert.deepEqual(both(removed, start).exerciseGrades, {});
  assert.equal(both(removed, act(start, 7000, { highlights: { h: { ...h, note: 'new', at: 7000 } } })).highlights.h.note, 'new');
});
run('saves of the previous version: nothing is lost', () => {
  const a = { ...empty, updatedAt: 10, readSections: { a: true, c: false } }, b = { ...empty, updatedAt: 20, readSections: { b: true, c: true } };
  assert.deepEqual(both(a, b).readSections, { a: true, b: true, c: true });
});
run('nothing new: nothing changes', () => {
  const a = quiz(empty, 1000, 'q', true); const m = mergeStates(a, structuredClone(a));
  assert.equal(m.state, a); assert.ok(!m.localChanged && !m.remoteChanged);
  const b = quiz(a, 2000, 'r', true); assert.ok(mergeStates(b, a).remoteChanged && !mergeStates(b, a).localChanged); assert.ok(mergeStates(a, b).localChanged && !mergeStates(a, b).remoteChanged);
});

const makeKv = () => {
  const store = new Map<string, string>();
  return {
    store,
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => { store.set(k, v); },
  };
};

const authHeaders = (extra: Record<string, string> = {}) => ({
  'Cf-Access-Authenticated-User-Email': 'Student@Example.com',
  'sec-fetch-site': 'same-origin',
  origin: 'https://tiwi.example',
  'content-type': 'application/json',
  ...extra,
});

run('sync key parsing accepts valid keys, defaults empty, and rejects invalid keys', () => {
  assert.equal(parseSyncKey(new Request('https://tiwi.example/api/sync')), 'default');
  assert.equal(parseSyncKey(new Request('https://tiwi.example/api/sync?key=')), 'default');
  assert.equal(parseSyncKey(new Request('https://tiwi.example/api/sync?key=tiwi:term_2026-S1.v2')), 'tiwi:term_2026-S1.v2');
  const bad = parseSyncKey(new Request('https://tiwi.example/api/sync?key=../etc/passwd'));
  assert.ok(bad instanceof Response);
  assert.equal(bad.status, 400);
  const tooLong = parseSyncKey(new Request(`https://tiwi.example/api/sync?key=${'a'.repeat(121)}`));
  assert.ok(tooLong instanceof Response);
  assert.equal(tooLong.status, 400);
});

run('isValidStatePayload whitelists top-level keys and requires plain objects for maps', () => {
  assert.equal(isValidStatePayload(empty), true);
  assert.equal(isValidStatePayload({ version: 1, readSections: {}, theme: 'dark', lastVisited: null }), true);
  assert.equal(isValidStatePayload({ version: 1, unexpectedKey: true }), false);
  assert.equal(isValidStatePayload({ version: 1, readSections: [] }), false);
  assert.equal(isValidStatePayload({ version: 1, quizResults: 'bad' }), false);
  assert.equal(isValidStatePayload({ version: 1, theme: 'neon' }), false);
  assert.equal(isValidStatePayload({ version: 2 }), true);
  for (const version of [0, 1.5, '1', undefined]) assert.equal(isValidStatePayload({ version }), false, String(version));
});

run('a save of a newer format is returned and never replaced by an older one', async () => {
  const kv = makeKv();
  const env = { STUDY_SYNC: kv };
  const put = (state: object, baseUpdatedAt?: number) => onRequestPut({
    request: new Request('https://tiwi.example/api/sync?key=t', { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ state, baseUpdatedAt }) }),
    env,
  });
  assert.equal((await put({ ...empty, updatedAt: 1000 })).status, 200);
  assert.equal((await put({ ...empty, version: 2, updatedAt: 2000 }, 1000)).status, 200);
  const kept = kv.store.get('study-state:student@example.com:t');

  const got = await (await onRequestGet({ request: new Request('https://tiwi.example/api/sync?key=t', { headers: authHeaders() }), env })).json() as { data: { version: number }; warning?: string };
  assert.equal(got.warning, undefined);
  assert.equal(got.data.version, 2);

  for (const base of [2000, undefined]) {
    const res = await put({ ...empty, updatedAt: 3000 }, base);
    assert.equal(res.status, 409);
    const body = await res.json() as { error: string; data: { version: number } };
    assert.equal(body.error, 'newer_version');
    assert.equal(body.data.version, 2);
  }
  assert.equal(kv.store.get('study-state:student@example.com:t'), kept);
});

run('sync GET/PUT namespaces keys in KV and handles corrupted remote JSON', async () => {
  const kv = makeKv();
  const putRes = await onRequestPut({
    request: new Request('https://tiwi.example/api/sync?key=term-a', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ state: { ...empty, updatedAt: 1000, readSections: { s1: true } }, baseUpdatedAt: 0 }),
    }),
    env: { STUDY_SYNC: kv },
  });
  assert.equal(putRes.status, 200);
  assert.ok(kv.store.has('study-state:student@example.com:term-a'));
  assert.ok(!kv.store.has('study-state:student@example.com:term-b'));

  const getOther = await onRequestGet({
    request: new Request('https://tiwi.example/api/sync?key=term-b', { headers: authHeaders() }),
    env: { STUDY_SYNC: kv },
  });
  assert.deepEqual((await getOther.json()).data, null);

  kv.store.set('study-state:student@example.com:broken', '{not valid json');
  const getBroken = await onRequestGet({
    request: new Request('https://tiwi.example/api/sync?key=broken', { headers: authHeaders() }),
    env: { STUDY_SYNC: kv },
  });
  assert.equal(getBroken.status, 200);
  assert.deepEqual(await getBroken.json(), {
    ok: true,
    user: 'Student@Example.com',
    data: null,
    warning: 'corrupted_remote',
  });
});

run('sync PUT clamps future updatedAt, detects 409 conflicts, and enforces streamed payload cap', async () => {
  const kv = makeKv();
  const before = Date.now();
  const futurePut = await onRequestPut({
    request: new Request('https://tiwi.example/api/sync?key=clock', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ state: { ...empty, updatedAt: before + 10 * 86_400_000 } }),
    }),
    env: { STUDY_SYNC: kv },
  });
  assert.equal(futurePut.status, 200);
  const futureJson = (await futurePut.json()) as { updatedAt: number };
  assert.ok(futureJson.updatedAt <= Date.now() + 60_000);

  const conflictRes = await onRequestPut({
    request: new Request('https://tiwi.example/api/sync?key=clock', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ state: { ...empty, updatedAt: futureJson.updatedAt }, baseUpdatedAt: 1 }),
    }),
    env: { STUDY_SYNC: kv },
  });
  assert.equal(conflictRes.status, 409);
  const conflictJson = (await conflictRes.json()) as { ok: boolean; error: string; data: { updatedAt: number } };
  assert.equal(conflictJson.ok, false);
  assert.equal(conflictJson.error, 'conflict');
  assert.equal(conflictJson.data.updatedAt, futureJson.updatedAt);

  const okRes = await onRequestPut({
    request: new Request('https://tiwi.example/api/sync?key=clock', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({ state: { ...empty, updatedAt: futureJson.updatedAt }, baseUpdatedAt: futureJson.updatedAt }),
    }),
    env: { STUDY_SYNC: kv },
  });
  assert.equal(okRes.status, 200);

  let cancelled = false;
  const hugeStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
    },
    cancel() {
      cancelled = true;
    },
  });
  const bigRes = await onRequestPut({
    request: new Request('https://tiwi.example/api/sync?key=clock', {
      method: 'PUT',
      headers: authHeaders(),
      body: hugeStream,
      duplex: 'half',
    } as RequestInit),
    env: { STUDY_SYNC: kv },
  });
  assert.equal(bigRes.status, 413);
  assert.equal(cancelled, true);
});

tasks.push(test('a host without the sync function is asked once, a passing failure is tried again', () => {
  assert.deepEqual([404, 501, 413].map(isSyncUnavailable), [true, true, true]);
  assert.deepEqual([200, 409, 429, 500, 503].map(isSyncUnavailable), [false, false, false, false, false]);
}));

await Promise.all(tasks);
console.log(`${n} sync tests passed`);
