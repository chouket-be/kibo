import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME } from './paths';

export type Model = 'quick' | 'normal' | 'strong';
export interface Ask {
  model: Model;
  system: string;
  prompt: string;
  /** JSON schema of the answer; without it the answer is plain text. */
  schema?: object;
  timeoutMs?: number;
}
export class CoachError extends Error {
  constructor(public code: 'limit' | 'timeout' | 'invalid' | 'unavailable' | 'signin', message: string) {
    super(message);
  }
}
export type Runner = (ask: Ask) => Promise<unknown>;

const MODEL_IDS: Record<Model, string> = {
  quick: 'gemini-4-hydrogen-low',
  normal: 'gemini-4-hydrogen-medium',
  strong: 'gemini-4-carbon-medium',
};
export const modelIds = (): string[] => Object.values(MODEL_IDS);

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
export const agyPath = (): string =>
  process.env.SPRINT_AGY ??
  (process.platform === 'win32' ? join(process.env.LOCALAPPDATA ?? join(HOME, 'AppData/Local'), 'agy/bin/agy.exe') : join(HOME, '.local/bin/agy'));
export const hasAgy = (): boolean => existsSync(agyPath());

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

export const isLimit = (text: string): boolean => /quota|usage limit|rate.?limit|RESOURCE_EXHAUSTED|\b429\b|limit (reached|exceeded)|out of .*credits/i.test(text);

interface Result { status?: string; response?: string; structured_output?: unknown; error?: string }

/** A few calls at a time: more would only reach the limit sooner. */
export function gate(size: number) {
  let free = size;
  const waiting: (() => void)[] = [];
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (free > 0) free--;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

export function geminiRunner(cwd: string, binary = agyPath()): Runner {
  const limit = gate(2);
  const once = (ask: Ask, model: string | null) =>
    new Promise<unknown>((resolve, reject) => {
      const { system, prompt, schema, timeoutMs = 180_000 } = ask;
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
      const content = `${system}\n\nAnswer directly. Do not use any tool unless this message asks you to read a file.\n\n${prompt}`;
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
