const assert = require('node:assert');
const test = require('node:test');
const { asker } = require('../updates.cjs');

const run = async (clicks) => {
  const opened = [];
  const shown = [];
  const ask = asker(
    { showMessageBox: async (box) => (shown.push(box), { response: clicks.shift() }) },
    (url) => opened.push(url),
    (key) => key,
  );
  return { restart: await ask('Kibo 9'), opened, shown };
};

test('the student can read what changes before updating, and is then asked again', async () => {
  const { restart, opened, shown } = await run([1, 0]);
  assert.equal(restart, true);
  assert.deepEqual(opened, ['https://kibo.chouket.be/nouveautes.html']);
  assert.equal(shown.length, 2);
  assert.deepEqual(shown[0].buttons, ['updateNow', 'updateNews', 'updateLater']);
});

test('closing the message puts the update off', async () => {
  const { restart, opened, shown } = await run([2]);
  assert.equal(restart, false);
  assert.deepEqual(opened, []);
  assert.equal(shown[0].cancelId, 2);
});
