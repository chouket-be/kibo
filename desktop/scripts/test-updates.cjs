const assert = require('node:assert');
const test = require('node:test');
const { asker } = require('../updates.cjs');

const summary = { fr: ['Planning plus lisible.', 'Sauvegardes datées.'], en: ['Clearer schedule.', 'Dated backups.'] };
const run = async (clicks, lang = 'fr', request = async () => Response.json(summary)) => {
  const opened = [];
  const shown = [];
  const ask = asker(
    async (box) => (shown.push(box), clicks.shift()),
    (url) => opened.push(url),
    (key) => key, () => lang, request,
  );
  return { restart: await ask('9.0.0'), opened, shown };
};

test('the student can read what changes before updating, and is then asked again', async () => {
  const { restart, opened, shown } = await run([1, 0]);
  assert.equal(restart, true);
  assert.deepEqual(opened, ['https://tiwi.chouket.be/nouveautes.html#v9.0.0']);
  assert.equal(shown[0].detail, '• Planning plus lisible.\n• Sauvegardes datées.');
  assert.equal(shown[1].detail, shown[0].detail);
  assert.equal(shown.length, 2);
  assert.deepEqual(shown[0].buttons, ['updateNow', 'updateNews', 'updateLater']);
});

test('English notes come from the downloaded version, not the latest one', async () => {
  let url;
  const { shown } = await run([2], 'en', async target => {
    url = target;
    return Response.json(summary);
  });
  assert.equal(url, 'https://tiwi.chouket.be/updates/v9.0.0.json');
  assert.equal(shown[0].detail, '• Clearer schedule.\n• Dated backups.');
});

test('missing, malformed or slow notes never prevent the restart choice', async () => {
  for (const request of [
    async () => new Response('', { status: 404 }),
    async () => new Response('<html>'),
    async () => Response.json({ ...summary, fr: ['Only one'] }),
    async () => { throw new DOMException('Timed out', 'TimeoutError'); },
  ]) {
    const { shown, restart } = await run([0], 'fr', request);
    assert.equal(shown[0].detail, '');
    assert.equal(restart, true);
  }
});

test('closing the message puts the update off', async () => {
  const { restart, opened, shown } = await run([2]);
  assert.equal(restart, false);
  assert.deepEqual(opened, []);
});
