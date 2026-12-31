import assert from 'node:assert/strict';
import { examInProgress } from '../src/utils/examInProgress';

const kept = new Map<string, string>();
const storage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
};
type Exam = { questions: string[] };
const thermo = examInProgress<Exam>('quiz', 'thermo', storage);

assert.equal(thermo.load(), null);
thermo.save({ questions: ['q1'] });
assert.deepEqual(examInProgress<Exam>('quiz', 'thermo', storage).load(), { questions: ['q1'] });
assert.equal(examInProgress<Exam>('quiz', 'reseaux', storage).load(), null, 'one exam per course');
assert.equal(examInProgress<Exam>('assisted', 'thermo', storage).load(), null, 'one per kind of exam');
thermo.clear();
assert.equal(thermo.load(), null);

kept.set('kibo:exam:quiz:thermo', '{cut');
assert.equal(thermo.load(), null, 'a damaged entry never breaks the screen');

// A full or forbidden storage must not stop an exam
const refusing = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('no'); } };
const broken = examInProgress<Exam>('quiz', 'thermo', refusing);
assert.equal(broken.load(), null);
broken.save({ questions: [] });
broken.clear();
console.log('  ✓ mock exam kept while away');
