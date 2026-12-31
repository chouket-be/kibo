import assert from 'node:assert/strict';
import { createClock } from '../src/store/clock';
import { addToCard, EMPTY_CARD, loadCard, mergeCards, readCard, restoreCard, saveCard, summaryOf, type Entry } from '../src/store/learner';
import { backupText } from '../src/store/profile';
import { DEFAULT_STATE, withDefaults } from '../src/store/state';

const store = new Map<string, string>();
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;

let passed = 0;
const test = (name: string, fn: () => void) => {
  store.clear();
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};

const at = Date.parse('2027-01-05T12:00:00');
const entry = (patch: Partial<Entry> = {}): Entry => ({ at, chapter: 'net:ch1', item: 'q1', kind: 'quiz', score: 1, first: true, seconds: 30, ...patch });

test('answers add up by device, course and month', () => {
  let card = addToCard(EMPTY_CARD, 'laptop', entry());
  card = addToCard(card, 'laptop', entry({ item: 'q2', score: 0, mistake: 'concept' }));
  card = addToCard(card, 'laptop', entry({ item: 'q1', first: false }));
  assert.deepEqual(card.lines['laptop|net|2027-01'], { answers: 3, firstTry: 2, firstRight: 1, timed: 3, seconds: 90, expected: 180, mistakes: { concept: 1 } });
});

test('a time is capped, and an answer without one does not count as timed', () => {
  let card = addToCard(EMPTY_CARD, 'd', entry({ seconds: 4000 }));
  card = addToCard(card, 'd', entry({ kind: 'exercise', difficulty: 'hard', seconds: 9999 }));
  card = addToCard(card, 'd', entry({ seconds: undefined }));
  const line = card.lines['d|net|2027-01'];
  assert.deepEqual([line.answers, line.timed, line.seconds, line.expected], [3, 2, 600 + 2700, 60 + 900]);
});

test('two devices merge without counting anything twice', () => {
  const laptop = addToCard(EMPTY_CARD, 'laptop', entry());
  const later = addToCard(laptop, 'laptop', entry({ item: 'q2' }));
  const phone = addToCard(EMPTY_CARD, 'phone', entry());
  const merged = mergeCards(mergeCards(later, phone), laptop);
  assert.deepEqual(summaryOf(merged), [{ courseId: 'net', answers: 3, firstTry: 3, firstRight: 3, timed: 3, seconds: 90, expected: 180, mistakes: {} }]);
  assert.deepEqual(mergeCards(merged, merged), merged);
});

test('the card travels in the backup, and an older backup is read as before', () => {
  const card = addToCard(EMPTY_CARD, 'laptop', entry());
  const text = backupText(DEFAULT_STATE, null, card);
  assert.equal(withDefaults(JSON.parse(text)).version, 1);
  restoreCard(text);
  assert.deepEqual(loadCard(), card);
  restoreCard(backupText(DEFAULT_STATE, null));
  assert.deepEqual(loadCard(), card);
});

test('restoring adds to what is there, and can be undone', () => {
  saveCard(addToCard(EMPTY_CARD, 'phone', entry()));
  const undo = restoreCard(backupText(DEFAULT_STATE, null, addToCard(EMPTY_CARD, 'laptop', entry())));
  assert.equal(Object.keys(loadCard().lines).length, 2);
  undo();
  assert.deepEqual(Object.keys(loadCard().lines), ['phone|net|2027-01']);
});

test('a damaged card is an empty one', () => {
  for (const raw of [null, 'x', { version: 2 }, { version: 1, lines: 4 }]) assert.deepEqual(readCard(raw), EMPTY_CARD);
  assert.deepEqual(readCard({ version: 1, lines: { bad: 1, 'd|c|2027-01': { answers: -1 } } }), EMPTY_CARD);
});

test('time runs from the last answer, only while the window is seen', () => {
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

console.log(`Journal: ${passed} tests passed`);
