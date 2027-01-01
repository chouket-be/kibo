import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../services/feedback/worker';
import { band, parseFeedback } from '../src/utils/feedback';
import { collectData, FEEDBACK_URL, sendFeedback, systemOf } from '../src/utils/feedbackSend';
import { noteError, recentErrors } from '../src/utils/recentErrors';
import { parseHash, routeToHash } from '../src/utils/router';

const DATA = {
  version: '2.4.1', platform: 'desktop', os: 'linux', lang: 'fr', screen: 'course',
  assistant: 'claude', courses: '2-5', projects: '0', errors: ['timeout'],
};

let n = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    n++;
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
};

/** GitHub is the only thing replaced: what the service sends to it is kept. */
let sent: { url: string; headers: Record<string, string>; body: { title: string; body: string; labels: string[] } }[] = [];
let githubStatus = 201;
globalThis.fetch = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
  sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
  return new Response('{"message":"secret detail"}', { status: githubStatus });
}) as unknown as typeof fetch;

const limited: string[] = [];
let allowed = true;
const env = {
  GITHUB_TOKEN: 'test-token',
  GITHUB_REPO: 'chouket-be/kibo-retours',
  PER_SENDER: { limit: async ({ key }: { key: string }) => (limited.push(key), { success: allowed }) },
  OVERALL: { limit: async () => ({ success: allowed }) },
};

const post = (body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  worker.fetch(
    new Request('https://retours.chouket.be/', {
      method,
      headers: { origin: 'https://tiwi.chouket.be', 'cf-connecting-ip': '192.0.2.7', ...headers },
      ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    }),
    env
  );

const reset = () => {
  sent = [];
  limited.length = 0;
  githubStatus = 201;
  allowed = true;
};

await test('a message alone is accepted', () => {
  assert.deepEqual(parseFeedback({ kind: 'idea', message: '  Un mode sombre  ' }), { kind: 'idea', message: 'Un mode sombre' });
});

await test('the attached data keeps exactly the listed fields', () => {
  assert.deepEqual(parseFeedback({ kind: 'bug', message: 'x', data: DATA })?.data, DATA);
});

await test('anything outside the list is refused', () => {
  const bad = [
    null,
    { kind: 'spam', message: 'x' },
    { kind: 'bug', message: '   ' },
    { kind: 'bug', message: 'x'.repeat(4001) },
    { kind: 'bug', message: 'x', email: 'a@b.c' },
    { kind: 'bug', message: 'x', data: { ...DATA, title: 'Mon mémoire' } },
    { kind: 'bug', message: 'x', data: { ...DATA, screen: '/home/someone/notes' } },
    { kind: 'bug', message: 'x', data: { ...DATA, version: '2.4.1 /home/someone' } },
    { kind: 'bug', message: 'x', data: { ...DATA, errors: ['ENOENT /home/someone'] } },
    { kind: 'bug', message: 'x', data: { ...DATA, errors: Array(6).fill('timeout') } },
  ];
  for (const b of bad) assert.equal(parseFeedback(b), null, JSON.stringify(b)?.slice(0, 120));
});

await test('counts are sent as ranges', () => {
  assert.deepEqual([0, 1, 2, 5, 6, 40].map(band), ['0', '1', '2-5', '2-5', '6+', '6+']);
});

await test('a valid message becomes one labelled issue', async () => {
  reset();
  const res = await post({ kind: 'bug', message: 'Le planning est vide', data: DATA });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://tiwi.chouket.be');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.github.com/repos/chouket-be/kibo-retours/issues');
  assert.equal(sent[0].headers.authorization, 'Bearer test-token');
  assert.equal(sent[0].body.title, '[bug] Le planning est vide');
  assert.deepEqual(sent[0].body.labels, ['bug']);
  assert.match(sent[0].body.body, /Le planning est vide/);
  assert.match(sent[0].body.body, /version: 2\.4\.1/);
});

await test('the address of the sender only counts attempts, it never reaches the issue', async () => {
  reset();
  await post({ kind: 'opinion', message: 'Bien' });
  assert.deepEqual(limited, ['192.0.2.7']);
  assert.doesNotMatch(JSON.stringify(sent), /192\.0\.2\.7/);
});

await test('a message cannot mention anyone nor leave its block', async () => {
  reset();
  await post({ kind: 'bug', message: '@octocat regarde\n```\n@octocat encore\n````\nfin' });
  const { title, body } = sent[0].body;
  assert.doesNotMatch(title, /@/);
  const fence = body.match(/^`{3,}/m)![0];
  assert.equal(fence.length, 5);
  assert.ok(body.startsWith(`${fence}text\n`) && body.endsWith(`\n${fence}`));
});

await test('a long message is cut in the title only', async () => {
  reset();
  await post({ kind: 'idea', message: `${'a'.repeat(200)}\nsuite` });
  assert.equal(sent[0].body.title, `[idea] ${'a'.repeat(60)}…`);
  assert.match(sent[0].body.body, new RegExp('a{200}\\nsuite'));
});

await test('the desktop app is accepted, another web site is not', async () => {
  reset();
  assert.equal((await post({ kind: 'idea', message: 'x' }, { origin: 'http://127.0.0.1:43117' })).status, 201);
  assert.equal((await post({ kind: 'idea', message: 'x' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post({ kind: 'idea', message: 'x' }, { origin: 'http://localhost.evil.example' })).status, 403);
  assert.equal(sent.length, 1);
});

await test('the browser may ask before sending', async () => {
  const res = await post(undefined, {}, 'OPTIONS');
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-methods'), 'POST');
  assert.equal(res.headers.get('access-control-allow-headers'), 'content-type');
});

await test('what is not a feedback is refused without reaching GitHub', async () => {
  reset();
  assert.equal((await post(undefined, {}, 'GET')).status, 405);
  assert.equal((await post('not json')).status, 400);
  assert.equal((await post({ kind: 'bug' })).status, 400);
  assert.equal((await post('x'.repeat(20_000))).status, 413);
  assert.equal(sent.length, 0);
});

await test('too many messages are refused', async () => {
  reset();
  allowed = false;
  assert.equal((await post({ kind: 'bug', message: 'x' })).status, 429);
  assert.equal(sent.length, 0);
});

await test('a failure of GitHub is reported without its details', async () => {
  reset();
  githubStatus = 422;
  const errors: unknown[] = [];
  const log = console.error;
  console.error = (...a: unknown[]) => void errors.push(a.join(' '));
  const res = await post({ kind: 'bug', message: 'x' });
  console.error = log;
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /secret detail/);
  assert.deepEqual(errors, ['github 422']);
});

await test('without its token the service says it is not ready', async () => {
  reset();
  const res = await worker.fetch(
    new Request('https://retours.chouket.be/', { method: 'POST', headers: { origin: 'https://tiwi.chouket.be' }, body: '{"kind":"bug","message":"x"}' }),
    { ...env, GITHUB_TOKEN: undefined }
  );
  assert.equal(res.status, 503);
  assert.equal(sent.length, 0);
});

await test('the app recognises the system it runs on', () => {
  const agents = {
    linux: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140', mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605',
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', android: 'Mozilla/5.0 (Linux; Android 15; Pixel)',
    ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', other: 'something else',
  };
  for (const [name, agent] of Object.entries(agents)) assert.equal(systemOf(agent), name);
});

await test('what the app collects is what the service accepts', () => {
  const data = collectData({
    version: '2.4.1', desktop: false, agent: 'Mozilla/5.0 (iPhone)', lang: 'fr', from: 'chapter',
    assistant: undefined, courses: 3, projects: 0, errors: ['timeout', 'ENOENT /home/someone', 'limit'],
  });
  assert.deepEqual(data, {
    version: '2.4.1', platform: 'web', os: 'ios', lang: 'fr', screen: 'chapter', assistant: 'none',
    courses: '2-5', projects: '0', errors: ['timeout', 'error', 'limit'],
  });
  assert.ok(parseFeedback({ kind: 'bug', message: 'x', data }));
  assert.equal(collectData({ version: '2.4.1', desktop: true, agent: '', lang: 'en', from: '/home/x', assistant: 'mistral', courses: 0, projects: 0, errors: [] }).screen, 'hub');
});

await test('only the last five error codes are remembered', () => {
  for (const code of ['limit', 'limit', 'timeout', 'invalid', 'signin', undefined, 'unavailable']) noteError(code);
  assert.deepEqual(recentErrors(), ['timeout', 'invalid', 'signin', 'error', 'unavailable']);
});

await test('sending says whether it arrived, and never throws', async () => {
  const feedback = { kind: 'idea' as const, message: 'x' };
  let asked: unknown;
  const answering = (status: number) => (async (url: string, init: unknown) => ((asked = [url, init]), new Response('{}', { status }))) as unknown as typeof fetch;
  assert.equal(await sendFeedback(feedback, answering(201)), 'sent');
  assert.deepEqual(asked, [FEEDBACK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(feedback), credentials: 'omit' }]);
  assert.equal(await sendFeedback(feedback, answering(429)), 'busy');
  assert.equal(await sendFeedback(feedback, answering(502)), 'failed');
  assert.equal(await sendFeedback(feedback, (async () => { throw new TypeError('offline'); }) as typeof fetch), 'failed');
});

await test('the form remembers the screen it was opened from', () => {
  assert.deepEqual(parseHash('#/feedback/course'), { name: 'feedback', from: 'course' });
  assert.deepEqual(parseHash('#/feedback'), { name: 'feedback' });
  assert.equal(routeToHash({ name: 'feedback', from: 'profile' }), '#/feedback/profile');
});

await test('the site lets the app reach the service and nothing else', () => {
  const csp = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  assert.match(csp, /connect-src 'self' https:\/\/retours\.chouket\.be;/);
  assert.equal(new URL(FEEDBACK_URL).origin, 'https://retours.chouket.be');
});

console.log(`✅ Feedback: ${n} tests passed.`);
