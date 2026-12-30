import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExamSetup } from '../src/types/setup';
import { accept, withDates, withPlatform } from '../src/utils/platform';

let n = 0;
const blank = (): ExamSetup => ({ id: `c${++n}`, code: '', title: '', date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: 'fr', links: [], folders: [] });
const card = (patch: Partial<ExamSetup>): ExamSetup => ({ ...blank(), ...patch });
const url = (id: number) => `https://moodle.example.org/course/view.php?id=${id}`;
const moodle = (title: string, code: string, id: number) => ({ title, code, links: [url(id)], date: '', time: '09:00', minutes: 120, oral: false, conditions: '', language: 'fr' as const });
const empty = () => false;
const titles = (list: { title: string }[]) => list.map((e) => e.title);

test('a course of the timetable takes the address of the same course on the platform', () => {
  const cards = [card({ title: 'Droit des contrats' }), card({ title: 'Stat.', code: 'lstat 1234' })];
  const { all, fetch, doubts, others } = withPlatform(cards, [moodle('LDROI1001 - Droit des contrats (2026)', 'LDROI1001-2026', 1), moodle('Statistique', 'LSTAT1234_2026', 2)], blank, empty);
  assert.deepEqual(all.map((e) => e.links[0]), [url(1), url(2)]);
  assert.deepEqual(fetch.map((e) => e.id), cards.map((e) => e.id));
  assert.deepEqual([doubts, others], [[], []]);
});

test('a course with another code is never given to a card, whatever its place', () => {
  const cards = [card({ title: 'Economie', code: 'LECON1001' }), card({ title: 'Droit des contrats', code: 'LDROI1001' })];
  const { all, doubts } = withPlatform(cards, [moodle('Droit des contrats', 'LDROI1001', 1)], blank, empty);
  assert.deepEqual(all.map((e) => e.links.length), [0, 1]);
  assert.deepEqual(doubts, []);
});

test('a course that only looks like a card is proposed, never taken', () => {
  const cards = [card({ title: 'Anatomie', code: 'LMED1101' }), card({ title: 'Chimie' })];
  const { all, fetch, doubts, others } = withPlatform(cards, [moodle('Anatomie pathologique', 'LMED2205', 1), moodle('Chimie', 'A', 2), moodle('Chimie', 'B', 3)], blank, empty);
  assert.deepEqual([all.map((e) => e.links.length), fetch], [[0, 0], []]);
  assert.deepEqual(doubts, [{ card: cards[0].id, link: url(1) }, { card: cards[1].id, link: url(2) }]);
  assert.equal(others.length, 3);
});

test('with cards already there, the other courses are only offered', () => {
  const cards = Array.from({ length: 8 }, (_, i) => card({ title: `Cours numéro ${i}` }));
  const listed = Array.from({ length: 40 }, (_, i) => moodle(`Cours numéro ${i}`, '', i));
  const { all, fetch, others } = withPlatform(cards, listed, blank, empty);
  assert.deepEqual([all.length, fetch.length, others.length], [8, 8, 32]);
});

test('with no card yet, every course is added, up to thirty', () => {
  const { all, fetch } = withPlatform([blank()], Array.from({ length: 40 }, (_, i) => moodle(`Cours ${i}`, '', i)), blank, empty);
  assert.deepEqual([all.length, fetch.length, all[0].title], [30, 30, 'Cours 0']);
});

test('a course already there is taken again only while it has no document', () => {
  const cards = [card({ title: 'Chimie générale', links: [url(3)] })];
  assert.deepEqual(withPlatform(cards, [moodle('Chimie', '', 3)], blank, empty).fetch, cards);
  assert.deepEqual(withPlatform(cards, [moodle('Chimie', '', 3)], blank, () => true).fetch, []);
});

test('a card without a name is kept while it holds something', () => {
  const link = card({ links: [url(3)] }), file = card({}), folder = card({ folders: ['Cours'] });
  const { all } = withPlatform([link, file, folder, blank()], [moodle('Chimie', '', 3)], blank, (e) => e === file);
  assert.deepEqual(all.map((e) => e.id), [link.id, file.id, folder.id]);
});

test('dates read afterwards fill only what the student left empty', () => {
  const cards = [card({ title: 'A', links: [url(1)], time: '14:00', minutes: 180 }), card({ title: 'B', links: [url(2)], date: '2027-01-11' })];
  const out = withDates(cards, [
    { link: url(1), date: '2027-01-20', time: '', minutes: null, oral: true, conditions: 'livre fermé', language: 'en' },
    { link: url(2), date: '2027-01-30', time: '10:00', minutes: 60, oral: false, conditions: '', language: null },
  ]);
  assert.deepEqual(out.map((e) => [e.date, e.time, e.minutes, e.oral, e.conditions, e.language]), [
    ['2027-01-20', '14:00', 180, true, 'livre fermé', 'en'],
    ['2027-01-11', '09:00', 120, false, '', 'fr'],
  ]);
  assert.deepEqual(titles(out), ['A', 'B']);
});

test('only what the student ticked is added to the cards', () => {
  const cards = [card({ title: 'Anatomie' }), card({ title: 'Chimie' })];
  const listed = [moodle('Anatomie pathologique', '', 1), moodle('Chimie A', '', 2), moodle('Histoire', '', 3)];
  const { all, fetch } = accept(cards, listed, [{ card: cards[1].id, link: url(2) }, { card: null, link: url(3) }, { card: null, link: url(2) }], blank);
  assert.deepEqual(all.map((e) => [e.title, e.links[0] ?? '']), [['Anatomie', ''], ['Chimie', url(2)], ['Histoire', url(3)]]);
  assert.deepEqual(fetch.map((e) => e.title), ['Chimie', 'Histoire']);
});
