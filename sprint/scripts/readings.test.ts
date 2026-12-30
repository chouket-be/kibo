import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExamSetup } from '../src/types/setup';
import { withReadings } from '../src/utils/readings';

let n = 0;
const blank = (): ExamSetup => ({ id: `c${++n}`, code: '', title: '', date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: 'fr', links: [], folders: [] });
const read = (title: string, date: string) => ({ title, code: '', date, time: '09:00', minutes: 120, oral: null });

test('one timetable file a week gives every course once', () => {
  const got = withReadings([blank()], [{ found: [read('Droit', '2027-01-11')] }, { found: [read('Statistique', '2027-01-18'), read('droit', '2027-01-11')] }, { found: [] }], blank);
  assert.deepEqual(got.map((e) => [e.title, e.date]), [['Droit', '2027-01-11'], ['Statistique', '2027-01-18']]);
});

test('with courses already typed, each file fills the dates it holds', () => {
  const cards = [{ ...blank(), title: 'Droit' }, { ...blank(), title: 'Statistique' }];
  const got = withReadings(cards, [{ exams: [{ course: 1, date: '2027-01-18', time: '14:00', minutes: null }] }, { exams: [{ course: 0, date: '2027-01-11', time: '', minutes: 90 }] }], blank);
  assert.deepEqual(got.map((e) => [e.title, e.date, e.time, e.minutes]), [['Droit', '2027-01-11', '09:00', 90], ['Statistique', '2027-01-18', '14:00', 120]]);
});

test('a page gives dates for the courses typed and exams of courses not typed', () => {
  const cards = [{ ...blank(), title: 'Droit' }, { ...blank(), title: 'Statistique' }];
  const got = withReadings(cards, [{ exams: [{ course: 0, date: '2027-01-11', time: '', minutes: null }], found: [read('statistique', '2027-01-18'), read('Économie', '2027-01-20')] }], blank);
  assert.deepEqual(got.map((e) => [e.title, e.date]), [['Droit', '2027-01-11'], ['Statistique', '2027-01-18'], ['Économie', '2027-01-20']]);
});
