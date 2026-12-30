import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { platform } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { HOME } from '../paths';
import { type Ask, type AskFile, CoachError, gate, isLimit, type Model, type Provider, type Quota, type Runner, type SetupState } from './types';

const exec = promisify(execFile);

const MODEL_IDS: Record<Model, string> = {
  quick: 'gemini-4-hydrogen-low',
  normal: 'gemini-4-hydrogen-medium',
  strong: 'gemini-4-carbon-medium',
};
const modelIds = (): string[] => Object.values(MODEL_IDS);

/** Nothing but reading a file of the work folder is allowed; the guard enforces it, these rules back it up. */
const SETTINGS = JSON.stringify({
  allowNonWorkspaceAccess: false,
  permissions: { deny: ['command(*)', 'write_file(*)', 'mcp(*)', 'read_url(*)', 'execute_url(*)'] },
});

/** Runs before every tool Gemini wants to use. Anything not listed is refused. */
const GUARD = `import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
let out = { decision: 'deny', reason: 'Only files of this folder can be read.' };
try {
  const { toolCall } = JSON.parse(readFileSync(0, 'utf8'));
  const path = toolCall?.args?.Path ?? toolCall?.args?.AbsolutePath;
  // "finish" is how Gemini hands back a structured answer
  if (toolCall?.name === 'finish') out = { decision: 'allow' };
  else if (toolCall?.name === 'read_file' && path && (realpathSync(resolve(root, path)) + sep).startsWith(root + sep)) out = { decision: 'allow' };
} catch {}
process.stdout.write(JSON.stringify(out));
`;

// Where Google's installer puts it on each system
const agyPath = (): string =>
  process.env.SPRINT_AGY ??
  (process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? join(HOME, 'AppData/Local'), 'agy/bin/agy.exe') : join(HOME, '.local/bin/agy'));

/** The folder Gemini works in, with its guard. */
export function workDir(data: string): string {
  const dir = join(data, 'work');
  mkdirSync(join(dir, '.agents'), { recursive: true });
  const real = realpathSync(dir);
  writeFileSync(join(real, '.agents/guard.mjs'), GUARD);
  // Inside the application, its own program only runs a script when told to behave as Node
  const asNode = !process.versions.electron ? '' : process.platform === 'win32' ? 'set ELECTRON_RUN_AS_NODE=1&& ' : 'ELECTRON_RUN_AS_NODE=1 ';
  writeFileSync(
    join(real, '.agents/hooks.json'),
    JSON.stringify({ guard: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `${asNode}"${process.execPath}" "${join(real, '.agents/guard.mjs')}"`, timeout: 10 }] }] } })
  );
  return real;
}

interface Result { status?: string; response?: string; structured_output?: unknown; error?: string }

/** Gemini opens a file by its own tool: it only needs to be told which one. */
const readFile = ({ path, pages }: AskFile): string => `Read the file ${path} once${pages ? `: pages ${pages[0]} to ${pages[1]} only, as page images with their text` : ''}.`;

export function geminiRunner(cwd: string, binary = agyPath()): Runner {
  const limit = gate(2);
  const once = (ask: Ask, model: string | null) =>
    new Promise<unknown>((resolve, reject) => {
      const { system, prompt, files, schema, timeoutMs = 180_000 } = ask;
      const args = [
        '--input-format', 'stream-json', '--output-format', 'stream-json', '--settings', SETTINGS,
        '--print-timeout', `${Math.ceil(timeoutMs / 1000)}s`,
        ...(model ? ['--model', model] : []),
        ...(schema ? ['--json-schema', JSON.stringify(schema)] : []),
      ];
      const child = spawn(binary, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '', err = '';
      const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs + 30_000);
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (err += d));
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(new CoachError('unavailable', `Gemini n'a pas pu démarrer : ${e.message}`));
      });
      child.on('close', () => {
        clearTimeout(timer);
        const line = out.split('\n').find((l) => l.startsWith('{') && l.includes('"event":"result"'));
        let res: Result = {};
        try {
          res = line ? (JSON.parse(line) as { result: Result }).result : {};
        } catch { /* reported below */ }
        const text = `${res.error ?? ''} ${err}`.trim();
        if (res.status !== 'SUCCESS') {
          if (/authentication|not signed in|agy login/i.test(text)) return reject(new CoachError('signin', 'La connexion à Gemini est perdue. Reconnecte-toi depuis la page Connecteurs.'));
          if (isLimit(text)) return reject(new CoachError('limit', 'La limite de ton abonnement Gemini est atteinte.'));
          if (/print timeout|DEADLINE/i.test(text)) return reject(new CoachError('timeout', 'Gemini a mis trop de temps. Réessaie.'));
          return reject(new CoachError('unavailable', text.slice(0, 300) || 'Gemini n’a pas répondu.'));
        }
        if (!schema) return resolve((res.response ?? '').trim());
        if (res.structured_output !== undefined) return resolve(res.structured_output);
        reject(new CoachError('invalid', 'Gemini a répondu dans un format inattendu. Réessaie.'));
      });
      const content = [system, 'Answer directly. Do not use any tool unless this message asks you to read a file.', ...(files ?? []).map(readFile), prompt].join('\n\n');
      child.stdin.on('error', () => {});
      child.stdin.end(`${JSON.stringify({ event: 'user', message: { content } })}\n`);
    });

  return (ask) =>
    limit(async () => {
      try {
        return await once(ask, MODEL_IDS[ask.model]);
      } catch (e) {
        // A plan without this model still answers with its default one
        if (e instanceof Error && /not recognized|unavailable for your|invalid model/i.test(e.message)) return once(ask, null);
        throw e;
      }
    });
}

export function readQuota(usage: string, models: string): Quota {
  const left = (label: string) => {
    const found = usage.split('\n').find((l) => l.startsWith('Gemini') && l.includes(label))?.match(/(\d+)%/);
    return found ? Number(found[1]) : null;
  };
  const offered = models.split('\n').map((l) => l.split(/\s+/)[0]);
  return { window: left('Five Hour'), week: left('Weekly'), missing: offered.length > 1 && modelIds().some((m) => !offered.includes(m)) };
}

/** When the quota window opens again, as Gemini reports it. */
export async function resetTime(now = Date.now(), read = async () => (await exec(agyPath(), ['usage'], { timeout: 60_000 })).stdout): Promise<number> {
  try {
    const spent = (await read()).split('\n').filter((l) => /Gemini/.test(l) && /\b0%/.test(l)).map((l) => Date.parse(l.trim().split(/\s+/).pop()!));
    const at = Math.max(...spent.filter((t) => t > now));
    if (Number.isFinite(at)) return at;
  } catch { /* fall through */ }
  return now + 30 * 60_000;
}

export function createGemini(data: string): Provider {
  const state: SetupState = { running: null, url: null, needsCode: false, error: null };
  let child: ChildProcess | null = null;

  function follow(c: ChildProcess, kind: 'install' | 'signin', failure: string) {
    child = c;
    Object.assign(state, { running: kind, url: null, needsCode: false, error: null });
    let out = '';
    const watch = (d: Buffer) => {
      out = (out + d.toString()).slice(-4000);
      if (kind !== 'signin') return;
      state.url = out.match(/https:\/\/accounts\.google\.com\/\S+/)?.[0] ?? state.url;
      state.needsCode = /authorization code|paste|enter the code/i.test(out);
    };
    c.stdout?.on('data', watch);
    c.stderr?.on('data', watch);
    c.on('error', (e) => Object.assign(state, { running: null, error: `${failure} ${e.message}` }));
    c.on('close', (code) => {
      child = null;
      Object.assign(state, { running: null, needsCode: false, error: code === 0 ? null : failure });
    });
  }

  /** Google's own installer, the one its documentation gives. */
  function install() {
    if (state.running) return;
    const [shell, args] =
      platform() === 'win32'
        ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'irm https://antigravity.google/cli/install.ps1 | iex']]
        : ['/bin/bash', ['-c', 'set -o pipefail; curl -fsSL https://antigravity.google/cli/install.sh | bash']];
    follow(spawn(shell, args as string[], { stdio: 'pipe', windowsHide: true }), 'install', 'L’installation de Gemini a échoué.');
  }
  /** Google's own sign-in page. Sprint never sees the password or the token. */
  function signin() {
    child?.kill();
    follow(spawn(agyPath(), ['login'], { stdio: 'pipe' }), 'signin', 'La connexion n’a pas abouti.');
  }
  const signedIn = async (): Promise<boolean> => existsSync(agyPath()) && (await exec(agyPath(), ['login', '--status'], { timeout: 30_000 }).then(() => true, () => false));
  const tell = async (command: string) => (await exec(agyPath(), [command], { timeout: 60_000 }).catch(() => ({ stdout: '' }))).stdout;

  return {
    id: 'gemini',
    run: geminiRunner(workDir(data)),
    status: async () => ({ installed: existsSync(agyPath()), signedIn: await signedIn() }),
    install,
    signin,
    code: (value) => void child?.stdin?.write(`${value.trim()}\n`),
    state: () => ({ ...state }),
    quota: async () => (existsSync(agyPath()) ? readQuota(await tell('usage'), await tell('models')) : null),
    resetTime: () => resetTime(),
  };
}
