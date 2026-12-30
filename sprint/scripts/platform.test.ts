import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExamSetup } from '../src/types/setup';
import { withPlatform } from '../src/utils/platform';

let n = 0;
const blank = (): ExamSetup => ({ id: `c${++n}`, code: '', title: '', date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: 'fr', links: [], folders: [] });
const card = (patch: Partial<ExamSetup>): ExamSetup => ({ ...blank(), ...patch });
const moodle = (title: string, code: string, id: number, date = '') => ({ title, code, links: [`https://moodle.example.org/course/view.php?id=${id}`], date, time: '14:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const });

test('a course read in the timetable takes the address of the same course on the platform', () => {
  const cards = [card({ title: 'Droit des contrats', date: '2027-01-11' }), card({ title: 'Stat.', code: 'LSTAT 1234' })];
  const { all, fetch } = withPlatform(cards, [moodle('LDROI1001 - Droit des contrats (2026)', 'LDROI1001', 1, '2027-01-30'), moodle('Statistique', 'LSTAT1234', 2, '2027-01-18')], blank);
  assert.deepEqual(all.map((e) => [e.id, e.title, e.date, e.links.length]), [[cards[0].id, 'Droit des contrats', '2027-01-11', 1], [cards[1].id, 'Stat.', '2027-01-18', 1]]);
  assert.deepEqual(fetch.map((e) => e.id), cards.map((e) => e.id));
});

test('a course no card stands for is added, an empty card is dropped', () => {
  const { all, fetch } = withPlatform([blank()], [moodle('Chimie', '', 3)], blank);
  assert.deepEqual(all.map((e) => e.title), ['Chimie']);
  assert.deepEqual(fetch, all);
});

test('a course already there with its address is not taken twice', () => {
  const found = moodle('Chimie', '', 3);
  const cards = [card({ title: 'Chimie générale', links: found.links })];
  assert.deepEqual(withPlatform(cards, [found], blank), { all: cards, fetch: [] });
});

test('two cards that could be the same course: the address goes to one only', () => {
  const cards = [card({ title: 'Chimie' }), card({ title: 'Chimie' })];
  const { all, fetch } = withPlatform(cards, [moodle('Chimie', '', 3)], blank);
  assert.deepEqual(all.map((e) => e.links.length), [1, 0]);
  assert.equal(fetch.length, 1);
});
