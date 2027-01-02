import assert from 'node:assert/strict';
import { addCourse, applySetupAnswer, fillEmptyCourses } from '../src/store/catalogEdit';
import { SAMPLE, sampleFor, serializeCatalog } from '../src/store/catalog';
import { backupText, DEFAULT_PROFILE, loadProfile, readBackup, restoreBackup, saveProfile } from '../src/store/profile';
import { addToCard, EMPTY_CARD, loadCard, saveCard } from '../src/store/learner';
import { DEFAULT_STATE, loadState, saveState } from '../src/store/state';
import { nextQuizResult } from '../src/utils/mastery';
import { needsHomeScreen } from '../src/utils/device';
import { validateAssistantImport, validateImportJson } from '../src/utils/importValidation';
import { markMessage, readMark, talkMessage } from '../src/utils/assistantMessages';
import { assistantUrl } from '../src/utils/assistantUrl';
import { looksScanned, withDocuments } from '../src/utils/pdfText';
import { repairMessage, setupMessage } from '../src/utils/setupMessage';

let n = 0;
function test(name: string, run: () => void | Promise<void>) {
  const result = run();
  if (result) return result.then(() => { n++; });
  n++;
}

const draft = { code: '', title: 'Algorithmique', date: '2027-03-01', time: '', professor: '', room: '', format: 'Written' as const, chapters: [] };
const mine = () => addCourse(SAMPLE, draft, '2027-01-04', 'fr', draft.date);

test('the sample is never a finished term', () => {
  const sample = sampleFor('2030-05-01');
  assert.deepEqual([sample.term.period.start, sample.term.period.end], ['2030-05-01', '2030-05-14']);
  assert.ok(sample.courses.every((c) => c.exam.dateIso.startsWith('2030-05-14')));
  assert.ok(validateImportJson(serializeCatalog(sample)).ok);
});

test('the message carries the courses, and a repair names the error', () => {
  const message = setupMessage(['Algorithmique'], { start: '2027-01-04', end: '2027-03-01' }, 60, 'fr');
  assert.match(message, /- Algorithmique/);
  assert.match(repairMessage(['courses[0].id'], 'en'), /- courses\[0\]\.id/);
});

test('the answer of the assistant joins the course already typed, under its name', () => {
  const current = mine();
  const original = current.courses[0];
  const answer = validateAssistantImport(JSON.stringify({
    kind: 'term-bundle',
    courses: [{
      ...original, id: 'algo', title: 'algorithmique', exam: { ...original.exam, dateIso: 'TBA' },
      plannedChapters: [{ id: 'ch01', num: 1, title: 'Les graphes', sourceLabel: 'Séance 2', description: 'Représenter un graphe' }],
    }],
  }));
  assert.ok(answer.ok && answer.bundle.kind === 'term-bundle');
  const next = applySetupAnswer(current, answer.bundle.courses);
  assert.equal(next.courses.length, 1);
  assert.equal(next.courses[0].title, 'Algorithmique');
  assert.equal(next.courses[0].exam.dateIso, current.courses[0].exam.dateIso);
  assert.ok(next.courses[0].plannedChapters.every((p) => p.selfStudy));
  assert.deepEqual(next.term, current.term);
});

test('without an assistant, a course gets numbered chapters to plan', () => {
  const next = fillEmptyCourses(mine(), (i) => `Chapitre ${i}`);
  assert.equal(next.courses[0].plannedChapters.length, 8);
  assert.ok(next.courses[0].plannedChapters.every((p) => p.selfStudy));
  assert.ok(validateImportJson(serializeCatalog(next)).ok);
});

test('backups round-trip with and without a catalog', () => {
  const { term, courses } = mine();
  for (const catalog of [undefined, { term, courses }]) {
    const checked = readBackup(backupText(DEFAULT_STATE, null, undefined, catalog));
    assert.ok(checked.ok);
    assert.equal(checked.backup.catalog?.storageKey, catalog?.term.storageKey);
    assert.deepEqual(checked.backup.progress, DEFAULT_STATE);
  }
});

await test('wrong files and malformed backups do not touch any saved data', async () => {
  const { term, courses } = mine();
  const current = 'current-term';
  const other = 'other-term';
  const catalog = { term: { ...term, storageKey: other }, courses };
  const progress = { version: 1, readSections: { a: true } };
  const card = addToCard(EMPTY_CARD, 'test', {
    at: Date.parse('2027-01-05T12:00:00Z'), chapter: 'algorithmique:ch1', item: 'q1', kind: 'quiz', score: 1, first: true,
  });
  const store = new Map([
    [current, JSON.stringify({ version: 1, readSections: { current: true } })],
    [other, JSON.stringify({ version: 1, readSections: { other: true } })],
    ['catalog', JSON.stringify(SAMPLE)],
  ]);
  const writes: string[] = [];
  let refusedKey: string | null = null;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === refusedKey) throw new DOMException('Full', 'QuotaExceededError');
        writes.push(key);
        store.set(key, value);
      },
      removeItem: (key: string) => store.delete(key),
    },
  });
  saveProfile({ ...DEFAULT_PROFILE, studies: 'Existing profile' });
  saveCard(card);
  const before = new Map(store);
  writes.length = 0;
  const writeCatalog = async (text: string, _: string, prepare: () => void) => {
    prepare();
    store.set('catalog', text);
    return { ok: true, message: '' } as const;
  };
  let adopted: string | undefined;
  const writeProgress = ({ key }: { key: string }) => { adopted = key; return true; };
  const files = [
    null, [], {}, { version: 1 }, { ...DEFAULT_PROFILE }, card, { ...catalog, kind: 'term-bundle' },
    ...[0, 1.5, '1'].map((version) => ({ ...progress, version, catalog })),
    { version: 1, profile: DEFAULT_PROFILE, learner: card, catalog },
    ...[{ readSections: [] }, { readSections: { a: 'yes' } }, { dayPlans: { '2027-01-04': {} } }].map(
      (wrong) => ({ ...progress, ...wrong, profile: DEFAULT_PROFILE, learner: card, catalog }),
    ),
    ...[[], { courses, term: null }, { courses, term: { storageKey: 123 } }, { term, courses: [{}] }].map(
      (wrong) => ({ ...progress, profile: DEFAULT_PROFILE, learner: card, catalog: wrong }),
    ),
    { ...progress, profile: false },
    { ...progress, learner: [] },
  ];
  for (const text of ['{broken', ...files.map((file) => JSON.stringify(file))]) {
    const result = await restoreBackup(text, current, false, writeCatalog, writeProgress);
    assert.equal(result.ok, false, text);
    assert.deepEqual(store, before, text);
  }
  assert.deepEqual(writes, []);

  const newer = JSON.stringify({ ...progress, version: 99, catalog });
  assert.deepEqual(await restoreBackup(newer, current, false, writeCatalog, writeProgress), { ok: false, reason: 'newer' });
  assert.deepEqual(store, before);
  store.set(other, newer);
  const restoredProfile = { ...DEFAULT_PROFILE, studies: 'Restored profile' };
  const valid = JSON.stringify({ ...progress, catalog, profile: restoredProfile, learner: card });
  assert.deepEqual(await restoreBackup(valid, current, false, writeCatalog, writeProgress), { ok: false, reason: 'newer' });
  assert.deepEqual(store, new Map(before).set(other, newer));
  assert.deepEqual(writes, []);

  store.set(other, before.get(other)!);
  assert.deepEqual(await restoreBackup(valid, current, true, writeCatalog, writeProgress), { ok: false, reason: 'newer' });
  assert.deepEqual(store, before);
  for (const key of ['kibo:profile:v1', 'kibo:learner:v1', other]) {
    refusedKey = key;
    // A changed learner card makes the learner write nontrivial.
    const extraCard = addToCard(card, 'phone', {
      at: Date.parse('2027-01-05T13:00:00Z'), chapter: 'algorithmique:ch1', item: 'q2', kind: 'quiz', score: 0, first: true,
    });
    const text = JSON.stringify({ ...progress, catalog, profile: restoredProfile, learner: extraCard });
    assert.equal((await restoreBackup(text, current, false, writeCatalog, writeProgress)).ok, false);
    assert.deepEqual(store, before, `a failed ${key} write must leave the previous desk intact`);
  }
  refusedKey = null;
  assert.equal((await restoreBackup(valid, current, false, async (_text, _key, prepare) => {
    prepare();
    return { ok: false, errors: ['catalog write refused'] };
  }, writeProgress)).ok, false);
  assert.deepEqual(store, before, 'a failed catalog write must not leave the staged profile or progress behind');
  assert.equal(adopted, undefined);
  assert.deepEqual(await restoreBackup(valid, current, false, writeCatalog, writeProgress), { ok: true });
  assert.equal(adopted, other);
  assert.deepEqual(loadState(other).readSections, { a: true });
  assert.equal(store.get(current), before.get(current));
  assert.deepEqual(JSON.parse(store.get('catalog')!).courses, courses);
  assert.deepEqual(loadProfile(), restoredProfile);
  assert.deepEqual(loadCard(), card);

  // The downloaded rescue comes from the in-memory answer, not the last stored copy.
  const answer = nextQuizResult(undefined, true, Date.parse('2027-01-05T13:00:00Z'));
  const question = 'synthetic:chapter:question';
  const inMemory = { ...DEFAULT_STATE, quizResults: { [question]: answer } };
  refusedKey = current;
  assert.equal(saveState(inMemory, current), false);
  assert.equal(loadState(current).quizResults[question], undefined);
  const cleanKey = 'blank-profile';
  store.set('kibo:calendar-links:v1', '[{"url":"https://calendar.example/private"}]');
  const rescue = backupText(inMemory, null);
  assert.ok(!rescue.includes('calendar.example'));
  assert.ok((await restoreBackup(rescue, cleanKey, false, writeCatalog, writeProgress)).ok);
  assert.deepEqual(loadState(cleanKey).quizResults[question], answer);
  assert.equal(store.get('kibo:calendar-links:v1'), '[{"url":"https://calendar.example/private"}]');
  Reflect.deleteProperty(globalThis, 'localStorage');
});

test('only an iPhone or iPad outside the home screen is asked to add it', () => {
  const ipad = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 };
  assert.ok(needsHomeScreen(ipad, false));
  assert.ok(!needsHomeScreen(ipad, true));
  assert.ok(!needsHomeScreen({ ...ipad, maxTouchPoints: 0 }, false));
});

test('a mark is read from the answer, and a broken one is told apart', () => {
  assert.match(markMessage({ statement: 'S', solution: 'R' }, 'A', 'fr'), /Ma réponse :\nA/);
  assert.deepEqual(readMark('Voici :\n```json\n{"score": 7, "mistake": "autre", "feedback": "Bien."}\n```'), { score: 0.7, mistake: 'none', feedback: 'Bien.' });
  assert.ok('error' in readMark('{"score": 14, "feedback": "x"}'));
  assert.ok('error' in readMark('pas du JSON'));
});

test('documents follow the message, and a scan is recognised', () => {
  assert.equal(withDocuments('M', [], 'fr'), 'M');
  assert.match(withDocuments('M', [{ name: 'a.pdf', text: 'T' }], 'fr'), /=== a\.pdf ===\nT$/);
  assert.ok(looksScanned('[p. 1]\n3'));
  assert.ok(!looksScanned('mot '.repeat(100)));
  assert.match(talkMessage(SAMPLE.courses[0].chapters[0], 'oral', 'en'), /# .+\n\n## /);
});

test('a short message travels in the address where the assistant reads it', () => {
  assert.equal(assistantUrl('https://claude.ai/new', 'claude', 'a & b'), 'https://claude.ai/new?q=a%20%26%20b');
  assert.equal(assistantUrl('https://gemini.google.com/app', 'gemini', 'a'), 'https://gemini.google.com/app');
  assert.equal(assistantUrl('https://chatgpt.com/', 'chatgpt', 'é'.repeat(2000)), 'https://chatgpt.com/');
});

console.log(`Setup: ${n} tests passed`);
