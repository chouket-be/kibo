import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serial } from '../src/utils/queue';

test('what arrives during another action waits for it, and a failure stops nothing', async () => {
  const add = serial(), log: string[] = [];
  const job = (name: string, ms: number, fails = false) => add(async () => {
    log.push(`${name} starts`);
    await new Promise((r) => setTimeout(r, ms));
    if (fails) throw new Error(name);
    log.push(`${name} ends`);
  });
  const first = job('a', 20, true), second = job('b', 1);
  await assert.rejects(first, /a/);
  await second;
  assert.deepEqual(log, ['a starts', 'b starts', 'b ends']);
});
