import assert from 'node:assert/strict';
import { binarySearch } from '../src/simulators/sample-101/searchTrace';

const found = (values: number[], target: number) => {
  const last = binarySearch(values, target).at(-1);
  return last?.outcome === 'found' ? last.mid : -1;
};

// Lesson example: discards the left side, then the right side.
assert.deepEqual(binarySearch([3, 8, 13, 21, 34, 42, 55, 68, 79], 42), [
  { low: 0, high: 8, mid: 4, outcome: 'right' },
  { low: 5, high: 8, mid: 6, outcome: 'left' },
  { low: 5, high: 5, mid: 5, outcome: 'found' },
]);

assert.deepEqual(binarySearch([], 1), []);
assert.equal(found([7], 7), 0);
assert.equal(found([7], 6), -1);
assert.equal(found([7], 8), -1);

// Every present value is found; values below, between and above are absent.
for (let n = 2; n <= 9; n++) {
  const values = Array.from({ length: n }, (_, i) => 2 * i - 4);
  for (let t = -6; t <= 2 * n - 3; t++) assert.equal(found(values, t), values.indexOf(t), `n=${n} t=${t}`);
}

const duplicates = [1, 2, 2, 2, 3];
assert.equal(duplicates[found(duplicates, 2)], 2);

assert.throws(() => binarySearch([2, 1], 1), /sorted/);
assert.throws(() => binarySearch([1, 1.5], 1), /integers/);
assert.throws(() => binarySearch([1, 2], Number.NaN), /integer/);

console.log('binary search: ok');
