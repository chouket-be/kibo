import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { applyCourses } from '../src/setup-courses';
import { COURSES } from '../src/data';
import type { Ask } from '../server/agents/types';
import { createAudio } from '../server/audio';
import { createCoach, stampOf, summaryStamp } from '../server/coach';
import { readSent } from '../server/learner';
import { createStore } from '../server/store';
import { chapterMastery, type Evidence } from '../src/utils/mastery';

const dir = mkdtempSync(join(tmpdir(), 'sprint-records-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const ref = { courseId: 'c1', chapterId: 'ch1' };
const chapter = {
  id: 'ch1', courseId: 'c1', num: 1, title: 'Un', sections: [{ id: 's1', title: 'a', markdown: 'm', keyPoints: [] }], exercises: [],
  quiz: [{ id: 'q1', type: 'mcq', q: 'Which port does DNS use?', options: ['53', '80'], answer: 0, explain: '' }],
  flashcards: [], glossary: [],
};
applyCourses(
  [{ id: 'c1', code: 'C1', title: 'Réseaux', shortTitle: 'Réseaux', language: 'fr', exam: { dateIso: '2027-01-10T09:00', format: 'Written', durationLabel: '2 h' }, chapters: [chapter] }] as never,
  { day: { start: '09:30', end: '21:30' }, periodStart: '2026-12-30' },
);

const missed = { level: 12, started: true, state: { quizResults: { 'c1:ch1:q1': { correct: false, attempts: 1, lastAnswered: 1, missedAt: 1 } } } };
const untouched = { level: 0, started: false, state: {} };

function setup(name: string) {
  const summaries = join(dir, name, 'summaries');
  mkdirSync(summaries, { recursive: true });
  const store = createStore(join(dir, name, 'data'));
  const asks: Ask[] = [];
  const script = 'Une phrase dite à voix haute. '.repeat(30);
  const run = async (ask: Ask) => (asks.push(ask), ask.schema ? { script } : `Résumé ${asks.length}`);
  const coach = createCoach(store, run, summaries, () => '');
  const audio = createAudio(store, { run, narrate: async () => Buffer.alloc(1), credits: async () => null });
  return { store, summaries, asks, coach, audio };
}

test('a question missed in the window is in the request for the summary', async () => {
  const { coach, asks } = setup('summary');
  await coach.summary(ref, missed);
  assert.match(asks[0].prompt, /<records>[\s\S]*Which port does DNS use\?[\s\S]*<\/records>/);
  assert.match(asks[0].prompt, /Level on this chapter: 12\/100/);
});

test('a chapter never worked on asks and stamps as before', async () => {
  const { coach, asks, summaries } = setup('untouched');
  await coach.summary(ref, untouched);
  assert.doesNotMatch(asks[0].prompt, /<records>/);
  assert.equal(readFileSync(join(summaries, 'c1-ch1.md.from'), 'utf8'), summaryStamp(chapter as never, ''));
  await coach.summary(ref);
  assert.equal(asks.length, 1);
});

test('a level that moves does not rewrite the summary; the student can ask for it', async () => {
  const { coach, asks } = setup('band');
  await coach.summary(ref, untouched);
  await coach.summary(ref, missed);
  assert.equal(await coach.summary(ref, { ...missed, level: 70 }), 'Résumé 1');
  assert.equal(asks.length, 1);
  assert.equal(await coach.summary(ref, { ...missed, level: 70 }, undefined, { force: true }), 'Résumé 2');
  assert.match(asks[1].prompt, /Level on this chapter: 70\/100/);
});

test('the audio is written from the records of the window', async () => {
  const { audio, asks } = setup('audio');
  assert.equal((await audio.status(ref, missed)).level, 12);
  await audio.start(ref, missed);
  await new Promise((r) => setTimeout(r, 20));
  assert.match(asks[0].prompt, /Which port does DNS use\?/);
});

test('what the student asked to forget reaches neither of them', async () => {
  const { store, coach, audio, asks } = setup('forget');
  store.setNote('c1:ch1', '- Confuses TCP and UDP');
  store.saveFixes('c1:ch1', [{ was: 'Confuses TCP and UDP', now: 'Knows TCP well' }]);
  await coach.summary(ref, missed);
  await audio.start(ref, missed);
  await new Promise((r) => setTimeout(r, 20));
  for (const ask of asks) {
    assert.match(ask.prompt, /Knows TCP well/);
    assert.doesNotMatch(ask.prompt, /Confuses TCP/);
  }
});

test('a damaged field is ignored', () => {
  for (const raw of [undefined, null, 'x', 4, [], {}, { level: 'high', started: true, state: {} }, { level: 3, started: true, state: null }])
    assert.equal(readSent(raw), undefined, JSON.stringify(raw));
  assert.deepEqual(readSent({ level: 400, started: true, state: { theme: 'dark', quizResults: 7 } }), { level: 100, started: true, state: {} });
});

test('mastery decides how guided a question is, over a longer curve in a hard course', async () => {
  let n = 0;
  const promptFor = async (level: number, difficulty?: 'easy' | 'normal' | 'hard', wish = '') => {
    const asks: Ask[] = [];
    const run = async (ask: Ask) => (asks.push(ask), { question: 'Q ?', criteria: [{ text: 'a', points: 2 }], modelAnswer: 'r', finalValues: [] });
    const name = `curve${n++}`;
    const coach = createCoach(createStore(join(dir, name)), run, join(dir, name), () => '', () => wish);
    await coach.next(ref, { level, difficulty });
    return asks[0].prompt;
  };
  const guided = /guide the question/, harder = /ask a harder question/;
  assert.match(await promptFor(10), guided);
  assert.match(await promptFor(50, 'hard'), guided);
  assert.doesNotMatch(await promptFor(50, 'normal'), guided);
  assert.match(await promptFor(78, 'normal'), harder);
  assert.doesNotMatch(await promptFor(78, 'hard'), harder);
  assert.match(await promptFor(90, 'hard'), harder);
  const chosen = await promptFor(10, 'hard', 'The student asks for harder questions than usual.');
  assert.match(chosen, /asks for harder questions/);
  assert.doesNotMatch(chosen, guided);
});

test('a question on a chapter is answered from its text, with the page of each passage', async () => {
  const { coach, asks } = setup('chat');
  const section = chapter.sections[0];
  const before = section.markdown;
  const owner = COURSES.find((c) => c.id === ref.courseId)!;
  const plan = owner.plannedChapters ?? [];
  owner.plannedChapters = [...plan, { id: 'ch99', num: 99, title: 'Le chapitre suivant' } as (typeof plan)[number]];
  section.markdown = 'Le préfixe le plus long gagne. <svg><path d="M0 0"/></svg>\n\n*Source : Cours 4.pdf, p. 6*';
  try {
    for (const mode of ['coach', 'hints-only', 'recall'] as const) {
      await coach.chat({ mode, ref, message: 'Quelle route ?', history: [] });
      const { system } = asks.at(-1)!;
      assert.match(system!, /<course>[\s\S]*## a\nLe préfixe le plus long gagne\.[\s\S]*\*Source : Cours 4\.pdf, p\. 6\*[\s\S]*<\/course>/);
      // Only this chapter is given: saying « not in your course » would be false
      assert.match(system!, /Je n’ai pas trouvé ça dans ce chapitre/);
      assert.doesNotMatch(system!, /dans ton cours/);
      assert.match(system!, /other chapters of the course[^\n]*Le chapitre suivant/);
      assert.doesNotMatch(system!, /<svg/);
    }
    await coach.chat({ mode: 'oral', ref, message: 'Prêt.', history: [] });
    assert.doesNotMatch(asks.at(-1)!.system!, /pas trouvé/, 'the examiner asks, they do not cite');
    await coach.chat({ mode: 'coach', message: 'Que réviser ?', history: [] });
    assert.doesNotMatch(asks.at(-1)!.system!, /pas trouvé/, 'without a chapter there is no text to cite');
  } finally {
    section.markdown = before;
    owner.plannedChapters = plan;
  }
});

test('an amended exercise gives way to its corrected version', async () => {
  const { store, coach } = setup('amend');
  store.writeJson('exercises.json', { old: { ...ref, id: 'old', kind: 'application', question: 'Q', points: 2, criteria: [{ text: 'a', points: 2 }], modelAnswer: 'a', hints: ['h'], helped: true, served: true, from: stampOf(chapter as never) } });
  coach.amend('old', { question: 'Q', modelAnswer: 'b', criteria: [{ text: 'b', points: 3 }] });
  const next = await coach.next(ref, {});
  assert.notEqual(next.id, 'old');
  assert.deepEqual([next.question, next.points, next.hints], ['Q', 3, []]);
  assert.equal(coach.item('old')!.outdated, true);
});

test('a failure restores no old success, and a generated exercise fills no course exercise', () => {
  const evidence = (): Evidence => ({ readSections: {}, quizResults: {}, exercisesDone: {}, exerciseGrades: {}, sm2Cards: {}, dayFeedbacks: {}, activity: {}, dayPlans: {}, attempts: {} });
  const ex = { title: '', source: '', difficulty: 'easy', statement: '', hints: [], solution: '' };
  const ch = { ...chapter, flashcards: [{ id: 'f1', front: 'f', back: 'b' }], exercises: Array.from({ length: 10 }, (_, i) => ({ ...ex, id: `e${i}` })) } as never;
  const at = Date.parse('2027-01-01T12:00:00'), later = Date.parse('2027-02-20T12:00:00');
  const e = evidence();
  e.quizResults['c1:ch1:q1'] = { correct: true, attempts: 1, lastAnswered: at };
  for (let i = 0; i < 4; i++) e.exerciseGrades[`c1:ch1:e${i}`] = { grade: 'alone', at };
  e.dayFeedbacks['2027-01-01'] = { date: '2027-01-01', dayFeeling: 50, note: '', savedAt: at, lessons: { 'c1:ch1': { score: 0 } } } as never;
  const before = chapterMastery(ch, e, later).level;
  e.sm2Cards['c1:ch1:f1'] = { reps: 0, lapses: 1, interval: 0, ease: 2.3, lastReviewed: later, due: 0 };
  e.exerciseGrades['c1:ch1:e9'] = { grade: 'failed', at: later };
  e.activity['c1:ch1'] = { '2027-02-20': 4 };
  assert.ok(chapterMastery(ch, e, later).level <= before);

  const g = evidence();
  for (let i = 0; i < 4; i++) g.exerciseGrades[`c1:ch1:e${i}`] = { grade: 'alone', at };
  const bare = { ...(ch as object), sections: [], quiz: [], flashcards: [] } as never;
  assert.equal(chapterMastery(bare, g, at).level, 40);
  g.attempts!['c1:ch1:e0'] = { score: 1, help: false, mistake: '', at };
  assert.equal(chapterMastery(bare, g, at).level, 40);
  g.attempts!['c1:ch1:generated'] = { score: 1, help: false, mistake: '', at };
  assert.equal(chapterMastery(bare, g, at).level, 45);

  const none = evidence();
  none.quizResults['c1:ch1:q1'] = { correct: true, attempts: 1, lastAnswered: at };
  assert.equal(chapterMastery({ ...(bare as object), quiz: chapter.quiz, exercises: [] } as never, none, at).level, 100);

  const one = { ...(bare as object), exercises: [{ ...ex, id: 'e0' }] } as never;
  const marked = evidence();
  marked.exerciseGrades['c1:ch1:e0'] = { grade: 'alone', at };
  assert.equal(chapterMastery(one, marked, at).level, 100);
  marked.attempts!['c1:ch1:e0'] = { score: 1, help: false, mistake: '', at };
  assert.equal(chapterMastery(one, marked, at).level, 100);

  // A solution without a date fades from the last success, whatever was failed or tried since
  const old = evidence();
  old.exercisesDone['c1:ch1:e0'] = true;
  old.quizResults['c1:ch1:q1'] = { correct: true, attempts: 1, lastAnswered: at };
  old.activity['c1:ch1'] = { '2027-01-01': 3 };
  const faded = chapterMastery(ch, old, later).level;
  old.activity['c1:ch1']['2027-02-10'] = 3;
  old.activity['c1:ch1']['2027-02-20'] = 3;
  old.sm2Cards['c1:ch1:f1'] = { reps: 0, lapses: 2, interval: 0, ease: 2.1, lastReviewed: later, due: 0 };
  assert.equal(chapterMastery(ch, old, later).level, faded);
});
