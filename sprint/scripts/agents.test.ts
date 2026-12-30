import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createProvider } from '../server/agents';
import { geminiRunner } from '../server/agents/gemini';

const dir = mkdtempSync(join(tmpdir(), 'sprint-agents-'));
after(() => rmSync(dir, { recursive: true, force: true }));

/** A program that answers like agy, and keeps what it was told. */
function fakeAgy() {
  const binary = join(dir, 'agy.cjs');
  const told = join(dir, 'told.json');
  writeFileSync(binary, `#!${process.execPath}
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  require('node:fs').writeFileSync(${JSON.stringify(told)}, input);
  console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: ' ok ' } }));
});
`);
  chmodSync(binary, 0o755);
  return { binary, told: () => (JSON.parse(readFileSync(told, 'utf8')) as { message: { content: string } }).message.content };
}

test('the files of a request are named to Gemini, which opens them itself', async () => {
  const agy = fakeAgy();
  const run = geminiRunner(dir, agy.binary);
  assert.equal(await run({ model: 'normal', system: 'S', prompt: 'Transcribe.', files: [{ path: '/w/a.pdf', pages: [11, 20] }] }), 'ok');
  assert.match(agy.told(), /Read the file \/w\/a\.pdf once: pages 11 to 20 only, as page images with their text\.\n\nTranscribe\./);
  await run({ model: 'normal', system: 'S', prompt: 'Transcribe.', files: [{ path: '/w/b.wav' }] });
  assert.match(agy.told(), /Read the file \/w\/b\.wav once\.\n\nTranscribe\./);
  await run({ model: 'normal', system: 'S', prompt: 'Just this.' });
  assert.doesNotMatch(agy.told(), /Read the file/);
});

test('the chosen provider is Gemini unless another one is known', () => {
  for (const id of [undefined, 'gemini', 'unknown']) assert.equal(createProvider(id, dir).id, 'gemini');
});

test('a provider whose program is missing says so, without failing', async () => {
  process.env.SPRINT_AGY = join(dir, 'nothing');
  const provider = createProvider('gemini', dir);
  assert.deepEqual(await provider.status(), { installed: false, signedIn: false });
  assert.equal(await provider.quota(), null);
});
