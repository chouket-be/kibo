import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { after, test } from 'node:test';
import { createProvider } from '../server/agents';
import { claudePlan, claudeRunner } from '../server/agents/claude';
import { codexAccount, codexPlan, codexRunner, strict } from '../server/agents/codex';
import { geminiRunner } from '../server/agents/gemini';
import { renderPages } from '../server/agents/pages';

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

test('a file outside the folder of Gemini is lent to it as a copy, taken back afterwards', async () => {
  const agy = fakeAgy();
  const work = realpathSync(mkdtempSync(join(dir, 'work-')));
  const outside = join(dir, 'page.png');
  writeFileSync(outside, 'ink');
  await geminiRunner(work, agy.binary)({ model: 'normal', system: 'S', prompt: 'Transcribe.', files: [{ path: outside }] });
  const named = agy.told().match(/Read the file (.+?page\.png) once/)![1];
  assert.ok(named.startsWith(work + sep), 'its guard only lets it read there');
  assert.deepEqual(readdirSync(work), [], 'nothing is left behind');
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

/** A PDF of a few pages, written by hand. */
function pdf(name: string, pages: number) {
  const kids = Array.from({ length: pages }, (_, i) => `${3 + i} 0 R`).join(' ');
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    `<</Type/Pages/Kids[${kids}]/Count ${pages}>>`,
    ...Array.from({ length: pages }, () => '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>'),
  ];
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => {
    const here = out.length;
    out += `${i + 1} 0 obj${o}endobj\n`;
    return here;
  });
  const table = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  const file = join(dir, name);
  writeFileSync(file, out);
  return file;
}

/** A program that prints the given lines, and keeps its arguments, its input and its keys. */
function fake(name: string, lines: object[]) {
  const binary = join(dir, `${name}.cjs`);
  const told = join(dir, `${name}.json`);
  writeFileSync(binary, `#!${process.execPath}
const fs = require('node:fs');
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  const args = process.argv.slice(2);
  const at = args.indexOf('--output-schema');
  fs.writeFileSync(${JSON.stringify(told)}, JSON.stringify({ args, input, keys: Object.keys(process.env).filter((k) => /API_KEY|AUTH_TOKEN/.test(k)), schema: at < 0 ? null : JSON.parse(fs.readFileSync(args[at + 1], 'utf8')) }));
  for (const line of ${JSON.stringify(lines)}) console.log(JSON.stringify(line));
});
`);
  chmodSync(binary, 0o755);
  return { binary, told: () => JSON.parse(readFileSync(told, 'utf8')) as { args: string[]; input: string; keys: string[]; schema: any } };
}

const SCHEMA = { type: 'object', properties: { title: { type: 'string' }, existing: { type: 'integer' } }, required: ['title'] };

test('a page of a document becomes an image, only for the pages asked', async () => {
  const images = await renderPages(pdf('three.pdf', 3), 2, 3, dir);
  assert.equal(images.length, 2);
  for (const image of images) assert.equal(readFileSync(image).subarray(1, 4).toString(), 'PNG');
});

test('Claude receives the pages as images, has no tool, and never uses a key of the computer', async () => {
  const claude = fake('claude', [{ type: 'result', subtype: 'success', is_error: false, result: '', structured_output: { title: 'T' } }]);
  process.env.ANTHROPIC_API_KEY = 'never-to-be-used';
  const out = await claudeRunner(dir, claude.binary)({ model: 'quick', system: 'S', prompt: 'P', schema: SCHEMA, files: [{ path: pdf('two.pdf', 2), pages: [1, 2] }] });
  delete process.env.ANTHROPIC_API_KEY;
  assert.deepEqual(out, { title: 'T' });
  const { args, input, keys } = claude.told();
  assert.equal(args[args.indexOf('--tools') + 1], '');
  for (const flag of ['--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands']) assert.ok(args.includes(flag), flag);
  assert.deepEqual((JSON.parse(input) as any).message.content.map((c: any) => c.type), ['image', 'image', 'text']);
  assert.deepEqual(keys, []);
});

test('the limit and the lost sign-in of Claude are told apart', async () => {
  const run = (result: string) => claudeRunner(dir, fake('claude-ko', [{ type: 'result', is_error: true, result }]).binary)({ model: 'normal', system: 'S', prompt: 'P' });
  await assert.rejects(run("You've hit your session limit"), { code: 'limit' });
  await assert.rejects(run('Not logged in · Please run /login'), { code: 'signin' });
});

test('ChatGPT is given a strict schema, and its empty fields are dropped', async () => {
  const codex = fake('codex', [{ type: 'item.completed', item: { type: 'agent_message', text: '{"title":"T","existing":null}' } }, { type: 'turn.completed' }]);
  assert.deepEqual(await codexRunner(dir, codex.binary)({ model: 'normal', system: 'S', prompt: 'P', schema: SCHEMA, files: [{ path: pdf('one.pdf', 1), pages: [1, 1] }] }), { title: 'T' });
  const { args, input, schema } = codex.told();
  assert.deepEqual(schema, strict(SCHEMA));
  assert.deepEqual([schema.additionalProperties, schema.required, schema.properties!.existing.type], [false, ['title', 'existing'], ['integer', 'null']]);
  // Without this one, ChatGPT keeps a way to run programs
  assert.ok(args.some((a, i) => a === '--disable' && args[i + 1] === 'code_mode_host'));
  assert.ok(args.includes('--ignore-user-config') && args.includes('-i') && args.at(-1) === '-');
  assert.match(input, /S\n\n.*P/s);
});

test('an answer of ChatGPT that used a tool is refused, and its limit is recognised', async () => {
  const run = (lines: object[]) => codexRunner(dir, fake('codex-ko', lines).binary)({ model: 'normal', system: 'S', prompt: 'P' });
  await assert.rejects(run([{ type: 'item.completed', item: { type: 'command_execution' } }, { type: 'item.completed', item: { type: 'agent_message', text: 'x' } }]), { code: 'invalid' });
  await assert.rejects(run([{ type: 'turn.failed', error: { message: "You've hit your usage limit." } }]), { code: 'limit' });
});

test('each provider is found by its name', () => {
  assert.deepEqual(['claude', 'chatgpt', 'gemini'].map((id) => createProvider(id, dir).id), ['claude', 'chatgpt', 'gemini']);
});

test('a free account and a paid-per-use one are told from a subscription', async () => {
  assert.equal(claudePlan({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro' }), null);
  assert.equal(claudePlan({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'free' }), 'free');
  assert.equal(claudePlan({ loggedIn: true, authMethod: 'api_key', subscriptionType: null }), 'api');
  assert.equal(codexPlan({ type: 'chatgpt', planType: 'plus' }), null);
  assert.equal(codexPlan({ type: 'chatgpt', planType: 'free' }), 'free');
  assert.equal(codexPlan({ type: 'chatgpt', planType: 'go' }), 'free');
  assert.equal(codexPlan({ type: 'apiKey' }), 'api');
  assert.equal(codexPlan(undefined), null);

  // The server answers on its output while its input stays open
  const binary = join(dir, 'codex-account.cjs');
  writeFileSync(binary, `#!${process.execPath}
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  if (JSON.parse(line).id === 2) console.log(JSON.stringify({ id: 2, result: { account: { type: 'chatgpt', planType: 'free' } } }));
});
`);
  chmodSync(binary, 0o755);
  assert.deepEqual(await codexAccount(binary, dir), { type: 'chatgpt', planType: 'free' });
});
