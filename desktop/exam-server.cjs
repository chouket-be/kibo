/** Exam mode: the engine that downloads and prepares the courses, run beside the window. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

/** The same address every time when possible: what the window remembers is tied to it. */
const PORT = 5637;

const free = (port) =>
  new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(0));
    probe.listen(port, '127.0.0.1', () => {
      const { port: got } = probe.address();
      probe.close(() => resolve(got));
    });
  });

async function startExamServer({ execPath, serverFile, dataDir, logFile, port = PORT, onExit = () => {} }) {
  const chosen = (await free(port)) || (await free(0));
  const origin = `http://127.0.0.1:${chosen}`;
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, 'a');
  const child = spawn(execPath, [serverFile], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', SPRINT_PORT: String(chosen), SPRINT_DATA: dataDir },
    stdio: ['ignore', log, log],
    windowsHide: true,
  });
  fs.closeSync(log);
  let exit = null;
  let stopped = false;
  child.on('error', () => (exit = -1));
  child.on('exit', (code) => {
    exit = code ?? -1;
    if (!stopped) onExit(exit);
  });
  /** Resolves once the engine is gone: its files can then be moved. */
  const stop = () => {
    stopped = true;
    if (exit !== null) return Promise.resolve();
    return new Promise((done) => {
      child.once('exit', done);
      child.kill();
    });
  };
  for (let i = 0; i < 150 && exit === null; i++) {
    if (await fetch(`${origin}/api/status`).then((r) => r.ok, () => false)) return { origin, stop };
    await new Promise((r) => setTimeout(r, 200));
  }
  stop();
  throw new Error(`Le moteur du mode examen ne répond pas. Journal : ${logFile}`);
}

module.exports = { startExamServer };
