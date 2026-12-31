import assert from 'node:assert/strict';
import { addCourse, applySetupAnswer, fillEmptyCourses } from '../src/store/catalogEdit';
import { SAMPLE, sampleFor, serializeCatalog } from '../src/store/catalog';
import { backupText, readBackup } from '../src/store/profile';
import { DEFAULT_STATE, withDefaults } from '../src/store/state';
import { needsHomeScreen } from '../src/utils/device';
import { validateImportJson } from '../src/utils/importValidation';
import { markMessage, readMark, talkMessage } from '../src/utils/assistantMessages';
import { assistantUrl } from '../src/utils/assistantUrl';
import { looksScanned, withDocuments } from '../src/utils/pdfText';
import { repairMessage, setupMessage } from '../src/utils/setupMessage';

let n = 0;
function test(name: string, run: () => void) {
  run();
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

test('the message carries the courses, and its example can be read back', () => {
  const message = setupMessage(['Algorithmique'], { start: '2027-01-04', end: '2027-03-01' }, 60, 'fr');
  assert.match(message, /- Algorithmique/);
  assert.ok(validateImportJson(message.slice(message.indexOf('{'))).ok);
  assert.match(repairMessage(['courses[0].id'], 'en'), /- courses\[0\]\.id/);
});

test('the answer of the assistant joins the course already typed, under its name', () => {
  const current = mine();
  const answer = validateImportJson(setupMessage(['x'], current.term.period, 60, 'fr').replace(/^[^{]*/, '').replace('Nom du cours', 'algorithmique'));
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

test('a backup carries the courses, and the progress reader ignores them', () => {
  const { term, courses } = mine();
  const text = backupText(DEFAULT_STATE, null, undefined, { term, courses });
  assert.equal(readBackup(text)?.catalog?.courses.length, 1);
  assert.ok(!('catalog' in withDefaults(JSON.parse(text))));
  assert.equal(readBackup(backupText(DEFAULT_STATE, null)), null);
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
