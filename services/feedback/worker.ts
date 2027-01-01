/** Receives the feedback sent from Tiwi and files it as an issue of a private repository. */
import { json, readBoundedText } from '../../functions/api/sync';
import { parseFeedback, type Feedback } from '../../src/utils/feedback';

interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
export interface Env {
  /** Secret, limited to the issues of the one repository. */
  GITHUB_TOKEN?: string;
  GITHUB_REPO: string;
  PER_SENDER: Limiter;
  /** Caps a flood coming from many addresses. */
  OVERALL: Limiter;
}

/** Room for the longest message, written in any alphabet. */
const MAX_BYTES = 16 * 1024;
const TITLE = 60;
/** The site, and the window of the desktop app, which is served by this computer. */
const ORIGINS = /^(https:\/\/(?:tiwi|kibo)\.chouket\.be|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;

function issueOf({ kind, message, data }: Feedback) {
  const line = message.split('\n')[0].replace(/@/g, '(at)');
  const all = data ? `${message}\n\n---\n${Object.entries(data).map(([k, v]) => `${k}: ${[v].flat().join(', ')}`).join('\n')}` : message;
  // Inside a code block nothing is a mention, a link or markup: the fence is longer than any the text holds
  const fence = '`'.repeat(Math.max(3, ...(all.match(/`+/g) ?? []).map((run) => run.length + 1)));
  return {
    title: `[${kind}] ${line.length > TITLE ? `${line.slice(0, TITLE)}…` : line}`,
    body: `${fence}text\n${all}\n${fence}`,
    labels: [kind],
  };
}

async function receive(request: Request, env: Env): Promise<Response> {
  if (!env.GITHUB_TOKEN) return json({ ok: false }, 503);
  // The address only counts attempts: it is neither logged nor sent further
  const sender = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (!(await env.PER_SENDER.limit({ key: sender })).success || !(await env.OVERALL.limit({ key: 'all' })).success)
    return json({ ok: false }, 429);
  const text = await readBoundedText(request, MAX_BYTES);
  if (text === 'too_large') return json({ ok: false }, 413);
  let feedback: Feedback | null = null;
  try {
    feedback = parseFeedback(JSON.parse(text));
  } catch {
    // Not JSON
  }
  if (!feedback) return json({ ok: false }, 400);
  const reply = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'tiwi-feedback',
    },
    body: JSON.stringify(issueOf(feedback)),
  });
  if (reply.ok) return json({ ok: true }, 201);
  // The status only: an answer of GitHub may repeat what was sent
  console.error(`github ${reply.status}`);
  return json({ ok: false }, 502);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('origin') ?? '';
    if (!ORIGINS.test(origin)) return json({ ok: false }, 403);
    const res =
      request.method === 'OPTIONS'
        ? new Response(null, { status: 204, headers: { 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } })
        : request.method === 'POST'
          ? await receive(request, env)
          : json({ ok: false }, 405);
    res.headers.set('access-control-allow-origin', origin);
    res.headers.set('vary', 'origin');
    return res;
  },
};
