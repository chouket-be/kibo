const assert = require('node:assert/strict');
const { test } = require('node:test');
const { keepEngine } = require('../engine-keeper.cjs');

const tick = () => new Promise((r) => setImmediate(r));

/** A fake engine: each start is recorded, succeeds or fails, and can die. */
function fake({ works = () => true } = {}) {
  const seen = { starts: 0, stopped: 0, gaveUp: [], die: null, time: 0 };
  const keeper = keepEngine({
    start: async (onExit) => {
      const n = ++seen.starts;
      if (!works(n)) throw new Error(`start ${n}`);
      seen.die = onExit;
      return { origin: `engine-${n}`, stop: async () => void seen.stopped++ };
    },
    onGiveUp: (error) => seen.gaveUp.push(error.message),
    now: () => seen.time,
  });
  return { keeper, seen };
}

test('asked twice in a row, the engine is started once', async () => {
  const { keeper, seen } = fake();
  await Promise.all([keeper.ensure(), keeper.ensure()]);
  assert.deepEqual([seen.starts, keeper.state(), keeper.origin()], [1, 'ready', 'engine-1']);
});

test('an engine that died is started again when Kibo asks for it', async () => {
  const { keeper, seen } = fake();
  await keeper.ensure();
  seen.die();
  assert.equal(keeper.wanted(), 'starting');
  await tick();
  assert.deepEqual([keeper.state(), keeper.origin(), seen.gaveUp], ['ready', 'engine-2', []]);
});

test('an engine that keeps failing is given up after three new tries, and said once', async () => {
  const { keeper, seen } = fake({ works: () => false });
  await keeper.ensure().catch(() => {});
  for (let i = 0; i < 6; i++) {
    keeper.wanted();
    await tick();
  }
  assert.deepEqual([seen.starts, keeper.wanted(), seen.gaveUp], [4, 'absent', ['start 4']]);
});

test('an engine that dies again and again is given up too, and one that lasted is not counted', async () => {
  const { keeper, seen } = fake();
  await keeper.ensure();
  for (let i = 0; i < 5; i++) {
    seen.time += 120_000;
    seen.die();
    keeper.wanted();
    await tick();
  }
  assert.deepEqual([keeper.state(), seen.gaveUp.length], ['ready', 0]);
  for (let i = 0; i < 6; i++) {
    seen.die();
    keeper.wanted();
    await tick();
  }
  assert.deepEqual([keeper.state(), seen.gaveUp.length], ['absent', 1]);
});

test('a stopped engine stays stopped until it is asked for by Kibo itself', async () => {
  const { keeper, seen } = fake();
  const starting = keeper.ensure();
  await keeper.stop();
  await starting;
  assert.deepEqual([seen.stopped, keeper.wanted(), seen.starts], [1, 'absent', 1]);
  await keeper.ensure();
  assert.deepEqual([keeper.state(), seen.starts], ['ready', 2]);
});

test('a running engine is told to stop at once: Kibo may be closing', async () => {
  const { keeper, seen } = fake();
  await keeper.ensure();
  const gone = keeper.stop();
  assert.equal(seen.stopped, 1);
  await gone;
});
