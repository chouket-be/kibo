import { execFile, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { promisify } from 'node:util';
import { HOME } from '../paths';
import { connector, installer } from './cli';
import { type Ask, type AskFile, CoachError, gate, isLimit, type Model, type Provider, type Quota, type Reset, type Runner, unknownReset } from './types';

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
      const { system, prompt, files: own = [], schema, timeoutMs = 180_000 } = ask;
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
          if (isLimit(text)) return reject(new CoachError('limit', 'La limite de ton compte Gemini est atteinte.'));
          if (/print timeout|DEADLINE/i.test(text)) return reject(new CoachError('timeout', 'Gemini a mis trop de temps. Réessaie.'));
          return reject(new CoachError('unavailable', text.slice(0, 300) || 'Gemini n’a pas répondu.'));
        }
        if (!schema) return resolve((res.response ?? '').trim());
        if (res.structured_output !== undefined) return resolve(res.structured_output);
        reject(new CoachError('invalid', 'Gemini a répondu dans un format inattendu. Réessaie.'));
      });
      const content = [system, 'Answer directly. Do not use any tool unless this message asks you to read a file.', ...own.map(readFile), prompt].join('\n\n');
      child.stdin.on('error', () => {});
      child.stdin.end(`${JSON.stringify({ event: 'user', message: { content } })}\n`);
    });

  const answer = async (ask: Ask) => {
    try {
      return await once(ask, MODEL_IDS[ask.model]);
    } catch (e) {
      // A plan without this model still answers with its default one
      if (e instanceof Error && /not recognized|unavailable for your|invalid model/i.test(e.message)) return once(ask, null);
      throw e;
    }
  };

  return (ask) =>
    limit(async () => {
      // Its guard refuses any file outside its folder: the others are lent to it as copies
      let lent = '';
      try {
        const files = ask.files?.map((f, i) => {
          // A file that is not there is named as asked: Gemini says it cannot read it
          if (!existsSync(f.path) || realpathSync(f.path).startsWith(cwd + sep)) return f;
          lent ||= mkdtempSync(join(cwd, 'lent-'));
          const path = join(lent, `${i}-${basename(f.path)}`);
          copyFileSync(f.path, path);
          return { ...f, path };
        });
        return await answer({ ...ask, files });
      } finally {
        if (lent) rmSync(lent, { recursive: true, force: true });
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

interface Bucket { remaining_fraction?: number; reset_time?: string }
interface Usage { command?: { data?: { groups?: { name?: string; buckets?: Bucket[] }[] } } }

/** At or under this part, a window is spent: Gemini is refused before it says zero. */
const SPENT = 0.01;

/** When each spent window of Gemini opens again, as Gemini reports it. */
function spent(out: string): number[] {
  if (out.trim().startsWith('{')) {
    const groups = (JSON.parse(out) as Usage).command?.data?.groups ?? [];
    return groups.filter((g) => g.name?.startsWith('Gemini')).flatMap((g) => g.buckets ?? []).filter((b) => (b.remaining_fraction ?? 1) <= SPENT).map((b) => Date.parse(b.reset_time ?? ''));
  }
  // The text of a version without --json
  return out.split('\n').filter((l) => /^Gemini/.test(l) && /\b[01]%/.test(l)).map((l) => Date.parse(l.trim().split(/\s+/).pop()!));
}

/** Every spent window has to be open again: the latest one decides. Unknown is said, never made up. */
export async function resetTime(now = Date.now(), read = async () => (await exec(agyPath(), ['usage', '--json'], { timeout: 60_000 })).stdout): Promise<Reset> {
  try {
    const at = spent(await read());
    if (at.length && at.every((t) => t > now)) return { at: Math.max(...at), known: true };
  } catch { /* fall through */ }
  return unknownReset(now);
}

export function createGemini(data: string): Provider {
  const setup = connector('Gemini');
  const signedIn = async (): Promise<boolean> => existsSync(agyPath()) && (await exec(agyPath(), ['login', '--status'], { timeout: 30_000 }).then(() => true, () => false));
  const tell = async (command: string) => (await exec(agyPath(), [command], { timeout: 60_000 }).catch(() => ({ stdout: '' }))).stdout;

  return {
    id: 'gemini',
    listens: true,
    run: geminiRunner(workDir(data)),
    status: async () => ({ installed: existsSync(agyPath()), signedIn: await signedIn() }),
    // Google's own installer and sign-in page: the password and the token are never seen
    install: () => setup.install(installer('curl -fsSL https://antigravity.google/cli/install.sh | bash', 'irm https://antigravity.google/cli/install.ps1 | iex')),
    signin: () => setup.signin(agyPath(), ['login']),
    code: setup.code,
    state: setup.state,
    quota: async () => (existsSync(agyPath()) ? readQuota(await tell('usage'), await tell('models')) : null),
    resetTime: () => resetTime(),
  };
}
