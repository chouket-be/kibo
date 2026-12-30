import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checked } from '../server/discover';
import type { ExamSetup } from '../src/types/setup';
import { languageOf, withLanguage } from '../src/utils/language';

test('the language of a course is read in its name', () => {
  const read = (titles: string[]) => titles.map(languageOf);
  const english = ['History of Art', 'Marine biology: methods of the field and lab', 'Marine chemistry and the science of cooking', 'Music theory', 'Databases', 'Ancient languages', 'Urban design', 'Learning to paint', 'Garden engineering'];
  assert.deepEqual(read(english), english.map(() => 'en'));
  assert.deepEqual(read(['Droit des contrats', 'Chimie organique', 'Probabilités', 'Gestion de projet', 'Réseaux informatiques']), ['fr', 'fr', 'fr', 'fr', 'fr']);
  assert.deepEqual(read(['Inleiding tot het recht', 'Organische scheikunde']), ['nl', 'nl']);
  assert.deepEqual(read(['', 'DEMO1001', 'Marketing']), [null, null, null], 'nothing is guessed without a sign');
});

const card = (patch: Partial<ExamSetup>): ExamSetup => ({ id: 'c1', code: '', title: '', date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: 'fr', links: [], folders: [], ...patch });

test('the card follows the name, unless the language was chosen', () => {
  assert.equal(withLanguage(card({ title: 'History of Art' })).language, 'en');
  assert.equal(withLanguage(card({ title: 'History of Art', languageChosen: true })).language, 'fr');
  assert.equal(withLanguage(card({ title: 'Marketing', language: 'nl' })).language, 'nl');
});

test('the language read on the course page is kept', () => {
  assert.equal(checked({ language: 'nl' }, 'page').language, 'nl');
  assert.equal(checked({ language: 'de' }, 'page').language, null);
});
