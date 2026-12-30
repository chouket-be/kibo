import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LOGOS } from '../../src/components/logos';

test('every assistant the student can choose has its mark', () => {
  const screen = readFileSync(new URL('../../src/engine/Agent.tsx', import.meta.url), 'utf8');
  const agents = [...screen.matchAll(/\{\s*id: '(\w+)',\s*name: /g)].map((m) => m[1]);
  assert.equal(agents.length, 3);
  for (const id of agents) assert.ok(id in LOGOS, id);
});

test('a mark is drawing commands only: nothing to load, nothing to run', () => {
  for (const [name, logo] of Object.entries(LOGOS)) assert.match(logo.path, /^[MmLlHhVvCcSsQqTtAaZz0-9 ,.-]+$/, name);
});
