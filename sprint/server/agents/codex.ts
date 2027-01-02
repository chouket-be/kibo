/** ChatGPT through Codex, the program the student installs and signs in to themselves. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME } from '../paths';
import { connector, events, installer, locate, once, withoutKeys } from './cli';
import { images } from './pages';
import { type Ask, CoachError, gate, isLimit, type Model, type Plan, type Provider, type Quota, type Runner, unknownReset } from './types';

const EFFORT: Record<Model, string> = { quick: 'low', normal: 'medium', strong: 'high' };
/**
 * Everything Codex could act with. Without `code_mode_host` among them it keeps a way to run programs:
 * checked with codex 0.180.0 on a file it was asked to read.
 */
const OFF = [
  'shell_tool', 'unified_exec', 'shell_snapshot', 'code_mode_host', 'incremental_exec_tools', 'incremental_tools', 'apps', 'plugins', 'remote_plugin',
  'multi_agent', 'multi_agent_v2', 'browser_use', 'browser_use_external', 'browser_use_full_cdp_access', 'in_app_browser', 'computer_use',
  'image_generation', 'hooks', 'goals', 'sleep_tool', 'tool_suggest', 'skill_mcp_dependency_install', 'mcp_connection_sharing', 'deferred_tool_world_state',
];
const program = () =>
  locate('codex', process.env.SPRINT_CODEX, process.platform === 'win32' ? [join(process.env.LOCALAPPDATA ?? join(HOME, 'AppData/Local'), 'Programs/OpenAI/Codex/bin')] : [join(HOME, '.local/bin')]);
const env = () => withoutKeys('OPENAI_API_KEY', 'CODEX_API_KEY');

type Schema = { type?: string | string[]; properties?: Record<string, Schema>; required?: string[]; items?: Schema; [key: string]: unknown };

/** ChatGPT wants every field named as required: a field that may be absent may then be null. */
export function strict(schema: Schema): Schema {
  if (schema.type === 'array' && schema.items) return { ...schema, items: strict(schema.items) };
  if (!schema.properties) return schema;
  const needed = new Set(schema.required ?? []);
  const properties = Object.fromEntries(
    Object.entries(schema.properties).map(([name, field]) => {
      const out = strict(field);
      return [name, needed.has(name) ? out : { ...out, type: [...[out.type ?? 'string'].flat(), 'null'] }];
    })
  );
  return { ...schema, properties, required: Object.keys(properties), additionalProperties: false };
}

const withoutNulls = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(withoutNulls)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, withoutNulls(v)]))
  : value;

interface Event { type?: string; message?: string; error?: { message?: string }; item?: { type?: string; text?: string } }

export function codexRunner(cwd: string, binary?: string): Runner {
  const limit = gate(2);
  return (ask: Ask) =>
    limit(async () => {
      const { system, prompt, schema, timeoutMs = 180_000 } = ask;
      const dir = mkdtempSync(join(cwd, 'codex-'));
      try {
        const seen = await images(ask.files ?? [], dir);
        if (schema) writeFileSync(join(dir, 'schema.json'), JSON.stringify(strict(schema as Schema)));
        const args = [
          'exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '-s', 'read-only',
          '--web-search', 'disabled', '--no-subagents', '-c', 'approval_policy="never"', '-c', `model_reasoning_effort="${EFFORT[ask.model]}"`,
          ...OFF.flatMap((name) => ['--disable', name]),
          ...(schema ? ['--output-schema', join(dir, 'schema.json')] : []),
          ...seen.flatMap((path) => ['-i', path]),
          '-',
        ];
        const done = await once(binary ?? program(), args, { cwd: dir, env: env(), timeoutMs: timeoutMs + 30_000, input: `${system}\n\nAnswer directly: you have no tool.\n\n${prompt}\n` })
          .catch((e: Error) => { throw new CoachError('unavailable', `ChatGPT n'a pas pu démarrer : ${e.message}`); });
        const seenEvents = events<Event>(done.out);
        // Nothing but words is expected: an answer built by acting is not kept
        if (seenEvents.some((e) => e.item && !['agent_message', 'reasoning', 'error', 'todo_list'].includes(e.item.type ?? '')))
          throw new CoachError('invalid', 'ChatGPT a voulu utiliser un outil : sa réponse n’est pas gardée.');
        const answer = seenEvents.filter((e) => e.type === 'item.completed' && e.item?.type === 'agent_message').pop()?.item?.text;
        if (done.code !== 0 || !answer) {
          const failure = seenEvents.filter((e) => e.type === 'turn.failed' || e.type === 'error').map((e) => e.error?.message ?? e.message).join(' ');
          const text = `${failure} ${done.err}`.trim();
          if (/not logged in|codex login|\b401\b|unauthorized/i.test(text)) throw new CoachError('signin', 'La connexion à ChatGPT est perdue. Reconnecte-toi depuis la page Connecteurs.');
          if (isLimit(text)) throw new CoachError('limit', 'La limite de ton compte ChatGPT est atteinte.');
          throw new CoachError(done.code === null ? 'timeout' : 'unavailable', text.slice(0, 300) || 'ChatGPT n’a pas répondu.');
        }
        if (!schema) return answer.trim();
        try {
          return withoutNulls(JSON.parse(answer));
        } catch {
          throw new CoachError('invalid', 'ChatGPT a répondu dans un format inattendu. Réessaie.');
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
}

export interface CodexAccount { type?: string; planType?: string | null }
export const codexPlan = (account: CodexAccount | undefined): Plan =>
  account?.type === 'apiKey' ? 'api' : ['free', 'go'].includes(account?.planType ?? '') ? 'free' : null;

interface Window { usedPercent: number; windowDurationMins?: number | null }
export interface CodexLimits { rateLimits?: { primary?: Window | null; secondary?: Window | null } }

/** What is left of the five hours and of the week: a window is known by its length, not by its place. */
export function codexQuota({ rateLimits }: CodexLimits): Quota {
  const left = (minutes: number) => {
    const found = [rateLimits?.primary, rateLimits?.secondary].find((w) => w?.windowDurationMins === minutes);
    return found ? Math.max(0, 100 - found.usedPercent) : null;
  };
  return { window: left(5 * 60), week: left(7 * 24 * 60), missing: false };
}

/** Asked to Codex's own server, which answers only while its input stays open. */
function codexAsk<T>(binary: string, cwd: string, method: string, params: object | undefined, timeoutMs = 15_000): Promise<T | undefined> {
  return new Promise((resolve) => {
    const child = spawn(binary, ['app-server'], { cwd, env: env(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let out = '';
    const end = (result?: T) => {
      clearTimeout(timer);
      child.kill();
      resolve(result);
    };
    const timer = setTimeout(end, timeoutMs);
    child.on('error', () => end());
    child.on('close', () => end());
    child.stdout.on('data', (d) => {
      out += d;
      // The last piece may be a line still being written
      const answer = events<{ id?: number; result?: T }>(out.slice(0, out.lastIndexOf('\n') + 1)).find((e) => e.id === 2);
      if (answer) end(answer.result);
    });
    child.stdin.on('error', () => {});
    const clientInfo = { name: 'tiwi', title: 'Tiwi', version: '1.0.0' };
    child.stdin.write([{ id: 1, method: 'initialize', params: { clientInfo } }, { method: 'initialized' }, { id: 2, method, params }].map((m) => `${JSON.stringify(m)}\n`).join(''));
  });
}

export const codexAccount = async (binary: string, cwd: string, timeoutMs?: number) => (await codexAsk<{ account?: CodexAccount }>(binary, cwd, 'account/read', {}, timeoutMs))?.account;

export function createCodex(data: string): Provider {
  const setup = connector('ChatGPT');
  const signedIn = async () => (await once(program(), ['login', 'status'], { env: env(), timeoutMs: 30_000 }).catch(() => null))?.code === 0;
  // The window asks every few seconds: the server of Codex is not started each time
  let known: { at: number; plan: Plan } | null = null;
  const plan = async () => {
    if (!known || Date.now() - known.at > 60_000) known = { at: Date.now(), plan: codexPlan(await codexAccount(program(), join(data, 'work'))) };
    return known.plan;
  };
  return {
    id: 'chatgpt',
    listens: false,
    run: codexRunner(join(data, 'work')),
    status: async () => {
      const installed = existsSync(program());
      const connected = installed && (await signedIn());
      return { installed, signedIn: connected, plan: connected ? await plan() : null };
    },
    install: () => setup.install(installer('curl -fsSL https://chatgpt.com/codex/install.sh | sh', 'irm https://chatgpt.com/codex/install.ps1 | iex'), { CODEX_NON_INTERACTIVE: '1' }),
    signin: () => {
      known = null;
      setup.signin(program(), ['login'], env());
    },
    code: setup.code,
    state: setup.state,
    quota: async () => {
      if (!existsSync(program())) return null;
      const found = await codexAsk<CodexLimits>(program(), join(data, 'work'), 'account/rateLimits/read', undefined);
      return found ? codexQuota(found) : null;
    },
    resetTime: async () => unknownReset(),
  };
}
