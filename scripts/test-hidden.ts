/** Items the student set aside as not useful: out of every screen, never out of the course. */
import assert from 'node:assert/strict';
import { COURSES } from '../src/data';
import { isValidStatePayload } from '../functions/api/sync';
import { importEngineProgress } from '../src/engine/progress';
import { hiddenIn, hiddenKey, withoutHidden } from '../src/store/hidden';
import { mergeStates, stampChanges } from '../src/store/merge';
import { DEFAULT_STATE, withDefaults, type StudyPersistedState } from '../src/store/state';
import { questionsBySection } from '../src/utils/sectionQuestions';

const course = COURSES[0];
const chapter = course.chapters.find((c) => c.quiz.length > 1 && c.flashcards.length && c.exercises.length)!;
const [card, quiz, exercise] = [chapter.flashcards[0], chapter.quiz[0], chapter.exercises[0]];
const key = (id: string, kind: 'card' | 'quiz' | 'exercise') => hiddenKey(course.id, chapter.id, id, kind);
const seen = (hidden: Record<string, boolean>) => withoutHidden(COURSES, hidden)[0].chapters.find((c) => c.id === chapter.id)!;

assert.equal(withoutHidden(COURSES, {}), COURSES, 'nothing hidden: the same list, so nothing is computed again');

const one = seen({ [key(quiz.id, 'quiz')]: true });
assert.equal(one.quiz.length, chapter.quiz.length - 1);
assert.ok(!one.quiz.some((q) => q.id === quiz.id));
assert.equal(one.flashcards.length, chapter.flashcards.length, 'the kind is part of the key');
assert.equal(one.sections, chapter.sections, 'the text stays');
assert.ok(!Object.values(questionsBySection(one)).flat().some((q) => q.id === quiz.id), 'no section asks it');
assert.ok(chapter.quiz.some((q) => q.id === quiz.id), 'the course itself is untouched');

const all = seen({ [key(card.id, 'card')]: true, [key(exercise.id, 'exercise')]: true });
assert.equal(all.flashcards.length, chapter.flashcards.length - 1);
assert.equal(all.exercises.length, chapter.exercises.length - 1);

assert.deepEqual(hiddenIn({ [key(card.id, 'card')]: true, 'other:ch01:q1:quiz': true }, course.id, chapter.id), [key(card.id, 'card')]);

assert.deepEqual(withDefaults({ hidden: { a: true } } as never).hidden, { a: true }, 'kept when the save is read');

const change = (from: StudyPersistedState, hidden: Record<string, boolean>, at: number) => stampChanges(from, { ...from, hidden, updatedAt: at }, at);
const hid = change(DEFAULT_STATE, { k: true }, 1000);
assert.deepEqual(mergeStates(DEFAULT_STATE, hid).state.hidden, { k: true }, 'hidden on one device, hidden on the other');
const shown = change(hid, {}, 2000);
assert.deepEqual(mergeStates(hid, shown).state.hidden, {}, 'shown again later: the later change wins');

const engine = change(DEFAULT_STATE, { [`${course.id}:ch01:q1:quiz`]: true }, 1000);
assert.deepEqual(importEngineProgress(DEFAULT_STATE, engine, [course.id]).hidden, engine.hidden);

assert.equal(isValidStatePayload(withDefaults({ hidden: { a: true } } as never)), true, 'the online sync takes it');

console.log('Hidden items: passed');
