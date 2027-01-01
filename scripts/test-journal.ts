import assert from 'node:assert/strict';
import { createClock } from '../src/store/clock';
import { addToCard, EMPTY_CARD, forgetCourse, forgetHabits, habitsOf, loadCard, mergeCards, paceOf, readCard, saveCard, summaryOf, type Entry, type LearnerCard } from '../src/store/learner';
import { backupText, restoreBackup, type RestoredProgress } from '../src/store/profile';
import { DEFAULT_STATE } from '../src/store/state';

const store = new Map<string, string>();
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;

let passed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  store.clear();
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
};

const at = Date.parse('2027-01-05T12:00:00');
const entry = (patch: Partial<Entry> = {}): Entry => ({ at, chapter: 'net:ch1', item: 'q1', kind: 'quiz', score: 1, first: true, seconds: 30, ...patch });

await test('answers add up by device, course and month', () => {
  let card = addToCard(EMPTY_CARD, 'laptop', entry());
  card = addToCard(card, 'laptop', entry({ item: 'q2', score: 0, mistake: 'concept' }));
  card = addToCard(card, 'laptop', entry({ item: 'q1', first: false }));
  assert.deepEqual(card.lines['laptop|net|2027-01'], { answers: 3, firstTry: 2, firstRight: 1, timed: 3, seconds: 90, expected: 180, mistakes: { concept: 1 } });
});

await test('a time is capped, and an answer without one does not count as timed', () => {
  let card = addToCard(EMPTY_CARD, 'd', entry({ seconds: 4000 }));
  card = addToCard(card, 'd', entry({ kind: 'exercise', difficulty: 'hard', seconds: 9999 }));
  card = addToCard(card, 'd', entry({ seconds: undefined }));
  const line = card.lines['d|net|2027-01'];
  assert.deepEqual([line.answers, line.timed, line.seconds, line.expected], [3, 2, 600 + 2700, 60 + 900]);
});

await test('two devices merge without counting anything twice', () => {
  const laptop = addToCard(EMPTY_CARD, 'laptop', entry());
  const later = addToCard(laptop, 'laptop', entry({ item: 'q2' }));
  const phone = addToCard(EMPTY_CARD, 'phone', entry());
  const merged = mergeCards(mergeCards(later, phone), laptop);
  assert.deepEqual(summaryOf(merged), [{ courseId: 'net', answers: 3, firstTry: 3, firstRight: 3, timed: 3, seconds: 90, expected: 180, mistakes: {} }]);
  assert.deepEqual(mergeCards(merged, merged), merged);
});

const restore = async (text: string): Promise<RestoredProgress> => {
  let restored: RestoredProgress | undefined;
  const noCatalog = async () => ({ ok: false as const, errors: ['No catalog expected'] });
  assert.deepEqual(await restoreBackup(text, 'test-journal-progress', false, noCatalog, (value) => { restored = value; return true; }), { ok: true });
  return restored!;
};

await test('the card travels in the backup, and an older backup is read as before', async () => {
  const card = addToCard(EMPTY_CARD, 'laptop', entry());
  const text = backupText(DEFAULT_STATE, null, card);
  await restore(text);
  assert.deepEqual(loadCard(), card);
  await restore(backupText(DEFAULT_STATE, null));
  assert.deepEqual(loadCard(), card);
});

await test('restoring adds to what is there, and can be undone', async () => {
  saveCard(addToCard(EMPTY_CARD, 'phone', entry()));
  const { undo, previous, text } = await restore(backupText(DEFAULT_STATE, null, addToCard(EMPTY_CARD, 'laptop', entry())));
  assert.equal(Object.keys(loadCard().lines).length, 2);
  assert.ok(await undo.run({ ...previous, updatedAt: Date.now() + 1 }, text, () => true));
  assert.deepEqual(Object.keys(loadCard().lines), ['phone|net|2027-01']);
});

await test('a damaged card is an empty one', () => {
  for (const raw of [null, 'x', { version: 2 }, { version: 1, lines: 4 }]) assert.deepEqual(readCard(raw), EMPTY_CARD);
  assert.deepEqual(readCard({ version: 1, lines: { bad: 1, 'd|c|2027-01': { answers: -1 } } }), EMPTY_CARD);
});

await test('time runs from the last answer, only while the window is seen', () => {
  let now = 0;
  const clock = createClock(() => now);
  now = 20_000;
  assert.equal(clock.take(), 20);
  now = 30_000;
  clock.see(false);
  now = 500_000;
  clock.see(true);
  now = 505_000;
  assert.equal(clock.take(), 15);
  now = 600_000;
  clock.reset();
  now = 604_000;
  assert.equal(clock.take(), 4);
});

const many = (n: number, patch: Partial<Entry>, card: LearnerCard = EMPTY_CARD) => {
  for (let i = 0; i < n; i++) card = addToCard(card, 'd', entry({ item: `q${i}`, ...patch }));
  return card;
};
const on = (day: string, hour: number) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00`);

await test('the habits are those of all the courses together', () => {
  let card = many(20, { at: on('2027-01-04', 9) });
  card = many(20, { at: on('2027-01-18', 20), chapter: 'law:ch1', score: 0, mistake: 'misread' }, card);
  card = many(20, { at: on('2027-01-19', 20), chapter: 'law:ch1', score: 0 }, card);
  const h = habitsOf(card, on('2027-01-20', 12));
  assert.deepEqual([h.answers, h.moment, h.best, h.mistake], [60, 'evening', { moment: 'morning', rate: 100, other: 0 }, 'misread']);
  assert.equal(h.daysPerWeek, 1);
});

await test('few answers say nothing', () => {
  const h = habitsOf(many(5, {}), on('2027-01-06', 12));
  assert.deepEqual(h, { answers: 5 });
});

await test('help asked for and answers given too fast are noticed', () => {
  let card = many(4, { kind: 'exercise', help: true, score: 0.6 });
  card = many(6, { kind: 'exercise' }, card);
  card = many(12, { seconds: 5, score: 0 }, card);
  card = many(30, { seconds: 50 }, card);
  const h = habitsOf(card, at);
  assert.equal(h.helpShare, 40);
  assert.equal(h.hasty, true);
});

await test('the pace is only told after enough timed answers', () => {
  assert.equal(paceOf(summaryOf(many(19, { seconds: 90 }))[0]), undefined);
  assert.equal(paceOf(summaryOf(many(20, { seconds: 90 }))[0]), 1.5);
});

await test('a course is erased alone, and so are the habits', () => {
  let card = addToCard(EMPTY_CARD, 'd', entry(), { code: 'NET', title: 'Networks' });
  card = addToCard(card, 'd', entry({ chapter: 'law:ch1' }), { code: 'LAW', title: 'Law' });
  assert.deepEqual(card.names.net, { code: 'NET', title: 'Networks' });
  const less = forgetCourse(card, 'net');
  assert.deepEqual(summaryOf(less).map((c) => c.courseId), ['law']);
  assert.equal(less.names.net, undefined);
  assert.equal(habitsOf(less, at).answers, 2);
  const none = forgetHabits(card);
  assert.equal(habitsOf(none, at).answers, 0);
  assert.equal(summaryOf(none).length, 2);
});

await test('habits and names travel and merge like the rest', () => {
  const a = addToCard(EMPTY_CARD, 'laptop', entry(), { code: 'NET', title: 'Networks' });
  const b = addToCard(EMPTY_CARD, 'phone', entry());
  const merged = mergeCards(a, b);
  assert.equal(habitsOf(merged, at).answers, 2);
  assert.deepEqual(readCard(JSON.parse(JSON.stringify(merged))), merged);
});

console.log(`Journal: ${passed} tests passed`);
