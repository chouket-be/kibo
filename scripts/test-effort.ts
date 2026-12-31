import assert from 'node:assert/strict';
import { addToCard, EMPTY_CARD, forgetCourse, mergeCards, readCard, setLevel, type Entry, type LearnerCard } from '../src/store/learner';
import type { Chapter, CourseMeta } from '../src/types/course';
import { courseDifficulty, sessionMinutes, withEffort } from '../src/utils/effort';
import { chapterMinutes } from '../src/utils/mastery';
import { DEFAULT_STATE } from '../src/store/state';
import type { SessionStep } from '../src/session/steps';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};

const at = Date.parse('2027-01-05T12:00:00');
const chapter = (id: string, difficulty?: number): Chapter => ({
  id, courseId: 'net', num: 1, title: id, sources: [], summary: '', estimatedMinutes: 40, difficulty,
  sections: [{ id: 's1', title: 'a', markdown: '', keyPoints: [] }, { id: 's2', title: 'b', markdown: '', keyPoints: [] }],
  glossary: [], flashcards: [], quiz: [], exercises: [],
});
const course = (...chapters: Chapter[]) => ({ id: 'net', chapters }) as CourseMeta;
const answers = (n: number, right: number, seconds?: number): LearnerCard => {
  let card = EMPTY_CARD;
  for (let i = 0; i < n; i++) card = addToCard(card, 'd', { at, chapter: 'net:c1', item: `q${i}`, kind: 'quiz', score: i < right ? 1 : 0, first: true, seconds } as Entry);
  return card;
};
const efforts = (c: CourseMeta, card: LearnerCard) => withEffort([c], card)[0].chapters.map((x) => Math.round((x.effort ?? 1) * 100) / 100);

test('without scores, answers or choice, nothing changes', () => {
  const courses = [course(chapter('c1'), chapter('c2'))];
  assert.equal(withEffort(courses, EMPTY_CARD)[0], courses[0]);
  assert.deepEqual(courseDifficulty(courses[0], EMPTY_CARD), { level: 'normal', source: 'none' });
});

test('the score of the agent is the default', () => {
  const c = course(chapter('c1', 1), chapter('c2', 3), chapter('c3', 5));
  assert.deepEqual(efforts(c, EMPTY_CARD), [0.85, 1, 1.25]);
  assert.deepEqual(courseDifficulty(course(chapter('c1', 4), chapter('c2', 5)), EMPTY_CARD), { level: 'hard', source: 'agent' });
  assert.ok(chapterMinutes(withEffort([c], EMPTY_CARD)[0].chapters[2]) > chapterMinutes(c.chapters[2]));
});

test('enough results speak before the agent, the student before both', () => {
  const c = course(chapter('c1', 5), chapter('c2', 5));
  assert.equal(courseDifficulty(c, answers(19, 2)).source, 'agent');
  assert.deepEqual(courseDifficulty(c, answers(20, 18)), { level: 'easy', source: 'results', rate: 90 });
  assert.deepEqual(efforts(c, answers(20, 18)), [0.85, 0.85]);
  assert.deepEqual(efforts(c, setLevel(answers(20, 18), 'net', 'hard')), [1.25, 1.25]);
});

test('chapters keep their place among themselves', () => {
  const [easy, hard] = efforts(course(chapter('c1', 1), chapter('c2', 5)), setLevel(EMPTY_CARD, 'net', 'normal'));
  assert.ok(easy < 1 && hard > 1);
});

test('the pace counts, within limits', () => {
  assert.deepEqual(efforts(course(chapter('c1')), answers(20, 14, 90)), [1.5]);
  assert.deepEqual(efforts(course(chapter('c1')), answers(20, 14, 600)), [1.6]);
  assert.deepEqual(efforts(course(chapter('c1')), answers(20, 14, 6)), [0.7]);
});

test('a choice is kept, merged, taken back and erased', () => {
  const card = setLevel(EMPTY_CARD, 'net', 'hard');
  assert.deepEqual(readCard(JSON.parse(JSON.stringify(card))), card);
  assert.equal(mergeCards(EMPTY_CARD, card).levels.net, 'hard');
  assert.equal(addToCard(card, 'd', { at, chapter: 'net:c1', item: 'q', kind: 'quiz', score: 1 }).levels.net, 'hard');
  assert.equal(setLevel(card, 'net', undefined).levels.net, undefined);
  assert.equal(forgetCourse(card, 'net').levels.net, undefined);
});

test('a session is as long as what is left to do in it', () => {
  const steps = (done: boolean): SessionStep[] => [{ id: 'summary', tab: 'study', done }, { id: 'recall', tab: 'study', done: false }];
  assert.equal(sessionMinutes(chapter('c1'), steps(false), DEFAULT_STATE, at), 45);
  assert.equal(sessionMinutes(chapter('c1'), steps(true), DEFAULT_STATE, at), 5);
  assert.equal(sessionMinutes({ ...chapter('c1'), effort: 1.25 }, steps(false), DEFAULT_STATE, at), 55);
});

console.log(`Effort: ${passed} tests passed`);
