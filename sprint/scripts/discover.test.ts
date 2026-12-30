import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CoachError, type Runner } from '../server/agents/types';
import { createDiscovery } from '../server/discover';

const page = { title: 'Mes cours', text: '', links: [] };
const listed = Array.from({ length: 40 }, (_, i) => ({ title: `Cours ${i}`, code: `C${i}`, link: `https://learn.school.be/course/view.php?id=${i}` }));

function platform(run: Runner) {
  const log: string[] = [];
  const scanner = {
    look: async () => ({ url: 'https://learn.school.be/my/courses.php', current: page, courses: async () => listed, visit: async (url: string) => (log.push(url), { title: 'T', text: 'Examen le 12 janvier 2027', links: [] }) }),
    hold: () => (log.push('held'), () => void log.push('released')),
  };
  return { log, discovery: createDiscovery(run, scanner as never, '/tmp') };
}
const settled = async (busy: () => boolean) => {
  for (let i = 0; i < 200 && busy(); i++) await new Promise((r) => setTimeout(r, 5));
};

test('every course Moodle lists comes at once, without asking the assistant', async () => {
  const { discovery, log } = platform(async () => assert.fail('nothing to ask'));
  discovery.start();
  await settled(() => discovery.state().stage === 'working');
  assert.deepEqual([discovery.state().stage, discovery.state().courses.map((c) => c.link)], ['done', listed.map((c) => c.link)]);
  assert.deepEqual(log, ['held'], 'the window is kept for the dates');
});

test('the dates are read afterwards, only for the courses asked', async () => {
  const { discovery, log } = platform(async () => ({ date: '2027-01-12', quote: 'Examen le 12 janvier 2027' }));
  discovery.start();
  await settled(() => discovery.state().stage === 'working');
  discovery.dates([listed[3].link, 'https://elsewhere.example/x']);
  await settled(() => discovery.state().dating);
  assert.deepEqual(discovery.state().dates.map((d) => [d.link, d.date]), [[listed[3].link, '2027-01-12']]);
  assert.deepEqual(log, ['held', listed[3].link, 'released']);
});

test('a spent quota loses neither the addresses nor the window', async () => {
  const { discovery, log } = platform(async () => { throw new CoachError('limit', 'La limite de ton compte est atteinte.'); });
  discovery.start();
  await settled(() => discovery.state().stage === 'working');
  discovery.dates([listed[0].link, listed[1].link]);
  await settled(() => discovery.state().dating);
  const s = discovery.state();
  assert.deepEqual([s.stage, s.courses.length, s.dates, s.dateError], ['done', 40, [], 'La limite de ton compte est atteinte.']);
  assert.deepEqual(log, ['held', listed[0].link, 'released'], 'it stops at the limit and lets the window go');
});
