import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSheet, checkFigures } from '../server/sheet';

const diagram = '```tiwi-markov\n{"caption":"States","states":["Q","B"],"matrix":[[0.8,0.2],[0.4,0.6]]}\n```';

test('a short sheet keeps the original diagram, rejects a wall of text and never truncates the solution', () => {
  const text = `## Which state?\n\n${diagram}\n\nThe outgoing probabilities add up to one.`;
  assert.equal(checkSheet(text), text);
  assert.throws(() => checkSheet('  '));
  assert.throws(() => checkSheet('word '.repeat(91)));
  assert.throws(() => checkSheet(('word '.repeat(81) + '\n\n').repeat(5)));
  assert.throws(() => checkSheet([diagram, diagram, diagram].join('\n\n')));
});

test('a chapter may contain many diagrams but not a broken one or an invalid transition', () => {
  const text = [diagram, diagram, diagram].join('\n\n');
  assert.equal(checkFigures(text), text);
  assert.throws(() => checkFigures(diagram.replace('0.8', '0.9')));
  assert.throws(() => checkFigures(diagram.slice(0, -3)));
  assert.throws(() => checkFigures('```tiwi-dots\n{}\n```'));
  assert.throws(() => checkFigures('```kibo-dots\n{}\n```'));
  assert.throws(() => checkSheet([diagram, diagram, diagram.replace('tiwi-', 'kibo-')].join('\n\n')));
  assert.equal(checkFigures('```js\nconst x = 1;\n```'), '```js\nconst x = 1;\n```');
});
