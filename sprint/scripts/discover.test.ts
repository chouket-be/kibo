import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDiscovery } from '../server/discover';

const page = { title: 'Mes cours', text: '', links: [] };

test('every course Moodle lists is taken, without asking the assistant which', async () => {
  const listed = Array.from({ length: 15 }, (_, i) => ({ title: `Cours ${i}`, code: `C${i}`, link: `https://learn.school.be/course/view.php?id=${i}` }));
  const scanner = { look: async () => ({ url: 'https://learn.school.be/my/courses.php', current: page, courses: async () => listed, visit: async () => null }) };
  const discovery = createDiscovery(async () => assert.fail('nothing to ask'), scanner as never, '/tmp');
  discovery.start();
  for (let i = 0; i < 100 && discovery.state().stage === 'working'; i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([discovery.state().stage, discovery.state().courses.map((c) => c.title)], ['done', listed.map((c) => c.title)]);
});
