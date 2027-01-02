import { extract } from '../server/extract';
import { strToU8, zipSync } from 'fflate';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { slotsBetween } from '../src/term.config';
import { backupDir, savedSession, syncSession } from '../server/backup';
import { BLOCKED, exportUrl, fileOnPage, isPublic } from '../server/links';
import { checked, createDiscovery } from '../server/discover';
import { collect, exportToDrive, inside } from '../server/drive';
import { resetTime } from '../server/agents/gemini';
import { isLimit } from '../server/agents/types';
import { readQuota } from '../server/agents/gemini';
import { createLibrary } from '../server/library';
import { createPreparer, lastMoment, shift, toChapter } from '../server/prepare';

const dir = mkdtempSync(join(tmpdir(), 'sprint-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const outline = { id: 'ch01', title: 'Un', description: '', files: [], include: true };
const raw = {
  title: 'x',
  summary: 's',
  estimatedMinutes: 500,
  difficulty: 9,
  sections: [{ title: 'a', markdown: 'm', keyPoints: [], sourcePages: 'f.pdf p. 1' }],
  glossary: [],
  flashcards: [{ q: 'q', a: 'a' }],
  quiz: [{ q: 'q', options: ['a', 'b'], answer: 1, explain: '' }, { q: 'bad', options: ['a'], answer: 4, explain: '' }],
  exercises: [],
} as never;

test('a chapter gets our ids and loses its broken questions', () => {
  const c = toChapter(raw, 'c1', outline, 2, ['f.pdf']);
  assert.equal(c.id, 'ch01');
  assert.equal(c.quiz.length, 1);
  assert.equal(c.estimatedMinutes, 90);
  assert.equal(c.difficulty, 5);
  assert.match(c.sections[0].markdown, /Source : f\.pdf p\. 1/);
});

test('what a course brought from before the engine holds is shown with it', () => {
  const lib = createLibrary(join(dir, 'extras'));
  const exam = { id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] };
  assert.equal(lib.courseMeta(exam).formulaSheetMarkdown, undefined);
  lib.saveOutline('c1', { chapters: [], examFiles: [] });
  writeFileSync(join(lib.data, 'courses/c1/course.json'), JSON.stringify({ formulaSheetMarkdown: '$a$', exam: { room: 'A.03' } }));
  const meta = lib.courseMeta(exam);
  assert.deepEqual([meta.formulaSheetMarkdown, meta.exam.room, meta.exam.format], ['$a$', 'A.03', 'Written']);
});

test('an empty chapter is refused', () => {
  assert.throws(() => toChapter({ ...(raw as object), sections: [] } as never, 'c1', outline, 1, []), /incomplet/);
});

test('quota messages are recognised, and the reset time read', async () => {
  assert.ok(isLimit('RESOURCE_EXHAUSTED: quota exceeded'));
  const now = Date.parse('2027-01-01T10:00:00Z');
  const at = await resetTime(now, async () => 'Gemini Models\tFive Hour Limit Remaining\t0%\t2027-01-01T12:00:00Z');
  assert.deepEqual(at, { at: Date.parse('2027-01-01T12:00:00Z'), known: true });
});

test('the scan never follows a link that acts, nor leaves the public web', () => {
  for (const url of ['https://m.example/login/logout.php?sesskey=1', 'https://m.example/mod/quiz/view.php?id=1', 'https://m.example/mod/assign/view.php?id=2']) assert.ok(BLOCKED.test(url), url);
  assert.ok(!BLOCKED.test('https://m.example/mod/resource/view.php?id=3'));
  for (const url of ['http://m.example/a', 'https://localhost/a', 'https://192.168.1.1/a', 'file:///etc/passwd']) assert.ok(!isPublic(url), url);
  assert.ok(isPublic('https://moodle.example.edu/course/view.php?id=1'));
  assert.match(exportUrl('https://docs.google.com/document/d/abc123/edit').url, /export\?format=docx$/);
});

test('a page about one file leads to it, a list does not', () => {
  assert.equal(fileOnPage('<a href="/f/a.pdf">x</a><a href="/f/a.pdf">y</a>', 'https://s.example/r/1'), 'https://s.example/f/a.pdf');
  assert.equal(fileOnPage('<a href="a.pdf">x</a><a href="b.pdf">y</a>', 'https://s.example/'), null);
});

test('the Drive is read inside itself and written only in Tiwi/', () => {
  const drive = join(dir, 'drive');
  mkdirSync(join(drive, 'Cours'), { recursive: true });
  mkdirSync(join(dir, 'secret'));
  symlinkSync(join(dir, 'secret'), join(drive, 'sortie'));
  writeFileSync(join(drive, 'Cours/a.pdf'), 'x');
  writeFileSync(join(drive, 'Cours/b.gdoc'), JSON.stringify({ doc_id: 'ID1' }));
  assert.throws(() => inside(drive, '../secret'));
  assert.throws(() => inside(drive, 'sortie'));
  const found = collect(drive, 'Cours');
  assert.equal(found.files.length, 1);
  assert.match(found.google[0].url, /document\/d\/ID1/);
  assert.equal(exportToDrive(drive, [{ code: '../../X', files: { '../Résumés': 'texte' } }]), 1);
  assert.equal(exportToDrive(drive, [{ code: '../../X', files: { '../Résumés': 'texte' } }]), 0);
  assert.ok(!existsSync(join(dir, 'X')));
  assert.equal(readFileSync(join(drive, 'Tiwi/X/Résumés.md'), 'utf8'), 'texte');
});

test('files are kept once, and only courses with a chapter are planned', () => {
  const lib = createLibrary(dir);
  lib.saveSettings({ exams: [{ id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: true, conditions: '', language: 'fr', links: [], folders: [] }] });
  const a = lib.addSource('c1', 'a.txt', Buffer.from('bonjour'), 'upload');
  lib.addSource('c1', 'b.txt', Buffer.from('bonjour'), 'upload');
  assert.equal(lib.sources('c1').length, 1);
  assert.equal(lib.addSource('c1', 'a.exe', Buffer.from('z'), 'upload'), null);
  lib.removeSource('c1', a!.id);
  assert.equal(lib.sources('c1').length, 0);
  assert.equal(lib.courses().length, 0);
  assert.throws(() => lib.sources('../x'));
});

test('adding a file later keeps what is written and never reuses a number', async () => {
  const lib = createLibrary(join(dir, 'later'));
  lib.saveSettings({ exams: [{ id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  const exam = lib.settings().exams[0];
  let answer: unknown = { chapters: [{ title: 'Un', description: '', files: [0] }], examFiles: [] };
  const p = createPreparer(lib, async () => answer, dir, () => {});
  lib.addSource('c1', 'a.txt', Buffer.from('a'), 'upload');
  const first = await p.outline(exam);
  lib.saveChapter('c1', toChapter(raw, 'c1', first.chapters[0], 1, []), first.chapters[0].files);
  assert.equal(p.missing().length, 0);
  // Nothing new: nothing is asked
  answer = null;
  assert.equal((await p.outline(exam)).chapters.length, 1);
  lib.addSource('c1', 'b.txt', Buffer.from('b'), 'upload');
  answer = { chapters: [{ title: 'Un', description: '', files: [0], existing: 0 }], examFiles: [] };
  const more = await p.outline(exam);
  assert.deepEqual(more.chapters.map((c) => c.id), ['ch01']);
  assert.equal(p.missing().length, 1);
  assert.equal(lib.courses()[0].chapters.length, 1, 'the old chapter stays readable until rewritten');
  answer = { chapters: [{ title: 'Neuf', description: '', files: [0, 1] }], examFiles: [] };
  assert.deepEqual((await p.outline(exam, true)).chapters.map((c) => c.id), ['ch02']);
});

test('transcription times are moved to their place in the recording', () => {
  assert.equal(shift('[00:00:05] a\n[00:09:50] b', 600), '[00:10:05] a\n[00:19:50] b');
  assert.equal(lastMoment('[00:00:05] a [00:09:50] b'), 590);
});

test('an exam date without its words on the page is thrown away', () => {
  const page = 'Examen écrit le   lundi 11 janvier à 16h.';
  assert.equal(checked({ date: '2027-01-11', quote: 'Examen écrit le lundi 11 janvier' }, page).date, '2027-01-11');
  assert.equal(checked({ date: '2027-01-12', quote: 'le mardi 12 janvier' }, page).date, '');
  assert.equal(checked({ date: '2027-01-12' }, page).date, '');
});

test('conditions are kept only when the page says them', () => {
  const page = 'Examen oral, livre fermé.';
  assert.equal(checked({ conditions: 'livre  fermé' }, page).conditions, 'livre  fermé');
  assert.equal(checked({ conditions: 'The page does not state when or in what format the exam takes place.' }, page).conditions, '');
});

test('courses are listed from the dashboard, then read one by one', async () => {
  const link = (href: string, text: string) => ({ href, text, section: '' });
  const home = { title: 'Mes cours', text: '', links: [link('https://m.example/course/view.php?id=1', 'Droit'), link('https://m.example/login/logout.php', 'Sortir')] };
  let closed = false;
  const scanner = {
    look: async () => ({ current: home, url: 'https://m.example/my/', courses: async () => [], visit: async () => ({ title: 'Droit', text: 'Examen le 12 janvier 2027.', links: [] }) }),
    close: async () => void (closed = true),
    hold: () => () => {},
  } as never;
  const answers: unknown[] = [{ courses: [{ link: 0, title: 'Droit' }, { link: 7, title: 'Inventé' }] }, { date: '2027-01-12', quote: 'Examen le 12 janvier 2027', oral: true }];
  const d = createDiscovery(async () => answers.shift(), scanner, dir);
  d.start();
  while (d.state().stage === 'working') await new Promise((r) => setTimeout(r, 5));
  assert.equal(d.state().stage, 'done', d.state().error);
  assert.deepEqual(d.state().courses, [{ title: 'Droit', code: '', link: 'https://m.example/course/view.php?id=1' }]);
  d.dates([d.state().courses[0].link]);
  while (d.state().dating) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(d.state().dates.map((c) => [c.date, c.oral]), [['2027-01-12', true]]);
  assert.ok(!closed, 'the window stays signed in for the downloads');
});

test('the quota and the missing models are read', () => {
  const q = readQuota('Gemini Models\tWeekly Limit Remaining\t52%\tx\nGemini Models\tFive Hour Limit Remaining\t7%\ty', 'Fetching available models...\ngemini-4-hydrogen-low\tFlash');
  assert.deepEqual(q, { window: 7, week: 52, missing: true });
});

test('a session follows the student from one device to another through the Drive', () => {
  const [a, b, drive] = ['deviceA', 'deviceB', 'cloud'].map((n) => join(dir, n));
  for (const d of [a, b, drive]) mkdirSync(d);
  const maps = ['readSections', 'exercisesDone', 'exerciseGrades', 'sm2Cards', 'dayFeedbacks', 'dayModes', 'dayPlans', 'pins', 'highlights', 'chapterNotes', 'attempts', 'activity', 'stamps'];
  const state = (answers: Record<string, unknown>) => ({ ...Object.fromEntries(maps.map((m) => [m, {}])), version: 1, updatedAt: Date.now(), quizResults: answers });
  const lib = createLibrary(a);
  lib.saveSettings({ step: 'done', drive, exams: [{ id: 'c1', code: '', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr', links: [], folders: [] }] });
  lib.addSource('c1', 'a.txt', Buffer.from('a'), 'upload');
  writeFileSync(join(a, 'progress.json'), JSON.stringify(state({ q1: { correct: true, lastAnswered: 1 } })));
  writeFileSync(join(a, 'elevenlabs.key'), 'secret');
  // Each device has its own assistant; what the student corrected follows them
  lib.saveSettings({ agent: 'chatgpt' });
  createLibrary(b).saveSettings({ agent: 'claude', webCheck: false });
  writeFileSync(join(a, 'learner.json'), JSON.stringify({ 'c1:ch1': [{ was: 'x', now: null }] }));
  writeFileSync(join(b, 'learner.json'), JSON.stringify({ 'c1:ch1': [{ was: 'y', now: 'z' }] }));
  syncSession(a, drive);
  assert.deepEqual(savedSession(drive), { courses: ['Droit'] });
  assert.ok(!existsSync(join(backupDir(drive), 'elevenlabs.key')));
  syncSession(b, drive);
  assert.equal(createLibrary(b).settings().exams[0].title, 'Droit');
  assert.equal(createLibrary(b).sources('c1').length, 1);
  assert.equal(createLibrary(b).settings().agent, 'claude');
  assert.equal(createLibrary(b).settings().webCheck, false, 'this computer keeps its own choice');
  writeFileSync(join(b, 'progress.json'), JSON.stringify(state({ q2: { correct: false, lastAnswered: 2 } })));
  syncSession(b, drive);
  syncSession(a, drive);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(a, 'progress.json'), 'utf8')).quizResults).sort(), ['q1', 'q2']);
  for (const d of [a, b]) assert.deepEqual(JSON.parse(readFileSync(join(d, 'learner.json'), 'utf8'))['c1:ch1'].map((f: { was: string }) => f.was).sort(), ['x', 'y']);
});

test('sessions stay between the chosen hours, meals free', () => {
  const slots = slotsBetween('09:00', '22:00');
  assert.ok(slots.length >= 4);
  assert.ok(slots.every((s) => s.start >= '09:00' && s.end <= '22:00'));
});

test('an external tool of Moodle is never opened', () => {
  assert.ok(BLOCKED.test('https://moodle.example/mod/lti/view.php?id=1'));
});

test('slides give their words only, whatever the line breaks of the file', async () => {
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<p:sld xmlns:a="x"><p:cSld><a:p><a:r><a:t>Segment </a:t></a:r><a:r><a:t xml:space="preserve">Routing &amp; MPLS</a:t></a:r></a:p><a:p><a:r><a:t>Second line</a:t></a:r></a:p></p:cSld></p:sld>';
  const out = await extract('a.pptx', Buffer.from(zipSync({ 'ppt/slides/slide1.xml': strToU8(xml) })));
  assert.deepEqual(out.pages, ['Segment Routing & MPLS\nSecond line']);
});

test('a course whose exam has no date is written after those that have one', () => {
  const data = join(dir, 'order');
  const lib = createLibrary(data);
  const exam = (id: string, date: string) => ({ id, code: '', title: id, date, time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] });
  lib.saveSettings({ exams: [exam('undated', ''), exam('later', '2027-01-20'), exam('soon', '2027-01-08')] });
  for (const id of ['undated', 'later', 'soon']) {
    const source = lib.addSource(id, 'notes.txt', Buffer.from('notes'), 'upload')!;
    lib.saveOutline(id, { chapters: [{ ...outline, files: [source.id] }], examFiles: [] });
  }
  const preparer = createPreparer(lib, async () => null, data, () => {});
  assert.deepEqual(preparer.missing().map((x) => x.exam.id), ['soon', 'later', 'undated']);
});

test('a chapter with nothing to examine is accepted without questions', () => {
  const c = toChapter({ ...(raw as object), flashcards: [], quiz: [], exercises: [] } as never, 'c1', outline, 0, []);
  assert.deepEqual([c.flashcards, c.quiz, c.exercises], [[], [], []]);
});
