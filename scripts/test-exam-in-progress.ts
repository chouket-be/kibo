import assert from 'node:assert/strict';
import { alreadySubmitted, examInProgress, keepSubmitted } from '../src/utils/examInProgress';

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

// A copy handed in stays handed in, and is recorded once
type Sheet = { endsAt: number; submittedAt?: number };
const sheets = examInProgress<Sheet>('quiz', 'optics', storage);
assert.equal(alreadySubmitted(null, 10), false);
assert.equal(alreadySubmitted({ endsAt: 10 }, 10), false, 'an exam kept by the previous version is still running');
assert.equal(alreadySubmitted({ endsAt: 10, submittedAt: 9 }, 10), true);
assert.equal(alreadySubmitted({ endsAt: 10, submittedAt: 9 }, 20), false, 'another attempt');

sheets.save({ endsAt: 10 });
keepSubmitted(sheets, { endsAt: 10, submittedAt: 9 });
assert.deepEqual(sheets.load(), { endsAt: 10, submittedAt: 9 });
sheets.save({ endsAt: 20 });
keepSubmitted(sheets, { endsAt: 10, submittedAt: 9 });
assert.deepEqual(sheets.load(), { endsAt: 20 }, 'an old report never replaces a newer exam');

// A full storage keeps neither: a running exam left behind would be recorded a second time
const full = examInProgress<Sheet>('quiz', 'optics', { ...storage, setItem: () => { throw new Error('full'); } });
sheets.save({ endsAt: 10 });
keepSubmitted(full, { endsAt: 10, submittedAt: 9 });
assert.equal(full.load(), null);
console.log('  ✓ mock exam handed in once');
