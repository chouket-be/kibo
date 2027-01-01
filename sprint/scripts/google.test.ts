import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'sprint-google-'));
const cloud = join(dir, 'cloud');
const binary = join(dir, 'rclone');
process.env.SPRINT_HOME = dir;
process.env.SPRINT_AGY = join(dir, 'no-agy');
process.env.SPRINT_RCLONE = binary;
process.env.FAKE_CLOUD = cloud;
after(() => rmSync(dir, { recursive: true, force: true }));

// Stands for rclone: the remote is a folder, a sign-in succeeds at once
writeFileSync(binary, `#!/usr/bin/env node
const fs = require('fs');
const [command, ...rest] = process.argv.slice(2);
const config = rest[rest.indexOf('--config') + 1];
const at = (p) => (p === 'tiwi:' || p === 'kibo:' ? process.env.FAKE_CLOUD : p);
if (command === 'config') {
  console.error('Make sure your Redirect URL is set to "http://127.0.0.1:53682/" in your custom config.');
  console.error('go to the following link: http://127.0.0.1:53682/auth?state=x');
  fs.writeFileSync(config, rest.join(' '));
} else if (command === 'copy') {
  fs.appendFileSync(process.env.FAKE_CLOUD + '.log', 'copy\\n');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(process.env.FAKE_DELAY || 0));
  if (!fs.existsSync(config)) process.exit(1);
  fs.mkdirSync(at(rest[0]), { recursive: true });
  fs.cpSync(at(rest[0]), at(rest[1]), { recursive: true, preserveTimestamps: true });
}
`);
chmodSync(binary, 0o755);

const exam = { id: 'c1', code: 'DR', title: 'Droit', date: '2027-01-10', time: '09:00', minutes: 90, oral: false, conditions: '', language: 'fr' as const, links: [], folders: [] };

async function device(t: { after: (f: () => void) => void }, name: string) {
  const { createApi } = await import('../server/api');
  const data = join(dir, name);
  mkdirSync(data, { recursive: true });
  const api = createApi(data, { run: async () => ({}), fetch: async () => new Response('') });
  const server = createServer((req, res) => void api.handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, body?: object) => (await fetch(url + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
  const until = async <T>(read: () => Promise<T>, ok: (v: T) => unknown) => {
    for (let i = 0; i < 200; i++) {
      const v = await read();
      if (ok(v)) return v;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('never happened');
  };
  return { data, call, until };
}

test('a Linux computer saves to Google Drive through rclone, and another one takes the session back', async (t) => {
  const { createLibrary } = await import('../server/library');
  const first = await device(t, 'first');
  createLibrary(first.data).saveSettings({ step: 'done', drive: null, exams: [exam] });

  await first.call('/api/drive/google', {});
  const drive = await first.until(() => first.call('/api/drive'), (d) => d.connected);
  assert.deepEqual([drive.google.connected, drive.google.installed], [true, true]);
  assert.equal(drive.google.url, 'http://127.0.0.1:53682/auth?state=x', 'the link to allow the access');
  assert.match(readFileSync(join(first.data, 'rclone.conf'), 'utf8'), /config_template .*Retourne dans Tiwi/, 'the page shown after allowing is ours');
  assert.match(readFileSync(join(first.data, 'rclone.conf'), 'utf8'), /scope drive\.file/);
  await first.call('/api/drive/export', {});
  assert.ok(existsSync(join(cloud, 'Tiwi/Sauvegarde/settings.json')), 'the session is in the Drive');

  const second = await device(t, 'second');
  await second.call('/api/drive/google', {});
  const found = await second.until(() => second.call('/api/drive/session'), (s) => s.session);
  assert.deepEqual(found.session.courses, ['Droit']);
  await second.call('/api/drive/restore', {});
  assert.equal((await second.call('/api/app')).settings.exams[0].title, 'Droit');

  await second.call('/api/settings', { drive: false });
  assert.equal(existsSync(join(second.data, 'rclone.conf')), false, 'disconnecting forgets the access');
});

test('copies asked while one is under way do not pile up', async (t) => {
  const { createLibrary } = await import('../server/library');
  const one = await device(t, 'slow');
  createLibrary(one.data).saveSettings({ step: 'done', drive: null, exams: [exam] });
  await one.call('/api/drive/google', {});
  await one.until(() => one.call('/api/drive'), (d) => d.connected);
  await one.call('/api/drive/export', {});

  process.env.FAKE_DELAY = '300';
  t.after(() => delete process.env.FAKE_DELAY);
  writeFileSync(cloud + '.log', '');
  for (let i = 0; i < 10; i++) await one.call('/api/sync');
  await one.call('/api/drive/export', {});
  const copies = readFileSync(cloud + '.log', 'utf8').trim().split('\n').length;
  assert.ok(copies <= 6, `${copies} copies`);
});

test('a session and an access saved before the rename are taken over once, and left as they were', async (t) => {
  const { createLibrary } = await import('../server/library');
  rmSync(cloud, { recursive: true, force: true });
  const former = join(cloud, 'Kibo/Sauvegarde');
  mkdirSync(join(former, 'notes'), { recursive: true });
  writeFileSync(join(former, 'notes/a.md'), 'ancienne note');
  writeFileSync(join(former, 'settings.json'), JSON.stringify({ step: 'done', drive: null, exams: [exam] }));

  const one = await device(t, 'renamed');
  writeFileSync(join(one.data, 'rclone.conf'), '[kibo]\ntype = drive\n');
  mkdirSync(join(one.data, 'google-drive'));
  createLibrary(one.data).saveSettings({ drive: join(one.data, 'google-drive') });
  await one.call('/api/drive/export', {});
  assert.deepEqual((await one.call('/api/drive/session')).session.courses, ['Droit']);
  await one.call('/api/drive/restore', {});
  assert.equal(readFileSync(join(one.data, 'notes/a.md'), 'utf8'), 'ancienne note');
  await one.call('/api/drive/export', {});
  assert.equal(readFileSync(join(cloud, 'Tiwi/Sauvegarde/notes/a.md'), 'utf8'), 'ancienne note');

  writeFileSync(join(former, 'notes/b.md'), 'écrite après');
  await one.call('/api/drive/export', {});
  assert.equal(existsSync(join(one.data, 'notes/b.md')), false, 'taken over once only');
  assert.equal(readFileSync(join(former, 'notes/a.md'), 'utf8'), 'ancienne note');
});
