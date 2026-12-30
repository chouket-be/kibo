const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const { startExamServer } = require('../exam-server.cjs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kibo-exam-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

/** Stands for the engine: answers its status, and says what it was started with. */
function engine(name, code) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, code);
  return file;
}
const ANSWERS = `require('node:http').createServer((q, r) => r.end(JSON.stringify({ data: process.env.SPRINT_DATA, node: process.env.ELECTRON_RUN_AS_NODE }))).listen(process.env.SPRINT_PORT, '127.0.0.1');`;

const start = (serverFile, extra) => startExamServer({ execPath: process.execPath, serverFile, dataDir: path.join(dir, 'data'), logFile: path.join(dir, 'exam.log'), ...extra });

test('the engine is started on this computer only, with the data folder of Kibo', async () => {
  const server = await start(engine('ok.cjs', ANSWERS));
  assert.match(server.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.deepEqual(await (await fetch(`${server.origin}/api/status`)).json(), { data: path.join(dir, 'data'), node: '1' });
  server.stop();
});

test('a port already taken is replaced by a free one', async () => {
  const first = await start(engine('ok.cjs', ANSWERS));
  const second = await start(engine('ok.cjs', ANSWERS), { port: Number(new URL(first.origin).port) });
  assert.notEqual(second.origin, first.origin);
  first.stop();
  second.stop();
});

test('an engine that stops at once is told, and is not waited for', async () => {
  await assert.rejects(start(engine('ko.cjs', 'process.exit(3)')), /moteur|engine/i);
});
