import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { stream } from '../server/stream';

const dir = mkdtempSync(join(tmpdir(), 'sprint-stream-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const answers = (res: Response) => (async () => res) as typeof fetch;

test('a large file is written to disk', async () => {
  const file = join(dir, 'a.mp4');
  assert.deepEqual(await stream('https://x.example/a', 'c=1', file, answers(new Response('video'))), { path: file });
  assert.equal(readFileSync(file, 'utf8'), 'video');
});

test('a redirection is not followed: the student has to sign in', async () => {
  const file = join(dir, 'b.mp4');
  assert.equal(await stream('https://x.example/b', '', file, answers(new Response(null, { status: 302, headers: { location: 'https://elsewhere.example' } }))), 'signin');
  assert.ok(!existsSync(file));
});

test('a file over the limit is left', async () => {
  const file = join(dir, 'c.mp4');
  assert.equal(await stream('https://x.example/c', '', file, answers(new Response('x', { headers: { 'content-length': String(4 * 1024 ** 3) } }))), null);
  assert.ok(!existsSync(file));
});
