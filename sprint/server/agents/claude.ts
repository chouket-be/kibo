/** Claude Code, the program the student installs and signs in to themselves. It is given no tool. */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';
import { HOME } from '../paths';
import { connector, events, installer, locate, once, withoutKeys } from './cli';
import { images } from './pages';
import { type Ask, CoachError, gate, isLimit, type Model, type Plan, type Provider, type Runner, unknownReset } from './types';

const MODELS: Record<Model, string> = { quick: 'haiku', normal: 'sonnet', strong: 'opus' };
const program = () => locate('claude', process.env.SPRINT_CLAUDE, [join(HOME, '.local/bin')]);
const env = () => withoutKeys('ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT');

interface Result { type?: string; is_error?: boolean; result?: string; structured_output?: unknown }

export function claudeRunner(cwd: string, binary?: string): Runner {
  const limit = gate(2);
  const run = async (ask: Ask, model: string | null, content: object[]) => {
    const { system, schema, timeoutMs = 180_000 } = ask;
    const args = [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      // No tool, no server, no setting of the computer: course material can ask for nothing
      '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
      '--system-prompt', system,
      ...(model ? ['--model', model] : []),
      ...(schema ? ['--json-schema', JSON.stringify(schema)] : []),
    ];
    const done = await once(binary ?? program(), args, { cwd, env: env(), timeoutMs: timeoutMs + 30_000, input: `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n` })
      .catch((e: Error) => { throw new CoachError('unavailable', `Claude n'a pas pu démarrer : ${e.message}`); });
    const result = events<Result>(done.out).find((e) => e.type === 'result');
    if (!result || result.is_error) {
      const text = `${result?.result ?? ''} ${done.err}`.trim();
      if (/not logged in|\/login|authentication|\b401\b|invalid api key/i.test(text)) throw new CoachError('signin', 'La connexion à Claude est perdue. Reconnecte-toi depuis la page Connecteurs.');
      if (isLimit(text) || /hit your .{0,20}limit/i.test(text)) throw new CoachError('limit', 'La limite de ton compte Claude est atteinte.');
      throw new CoachError(done.code === null ? 'timeout' : 'unavailable', text.slice(0, 300) || 'Claude n’a pas répondu.');
    }
    if (!schema) return (result.result ?? '').trim();
    if (result.structured_output !== undefined) return result.structured_output;
    throw new CoachError('invalid', 'Claude a répondu dans un format inattendu. Réessaie.');
  };

  return (ask) =>
    limit(async () => {
      const dir = mkdtempSync(join(cwd, 'claude-'));
      try {
        const seen = await images(ask.files ?? [], dir);
        const content = [
          ...seen.map((path) => ({ type: 'image', source: { type: 'base64', media_type: extname(path) === '.png' ? 'image/png' : 'image/jpeg', data: readFileSync(path).toString('base64') } })),
          { type: 'text', text: ask.prompt },
        ];
        try {
          return await run(ask, MODELS[ask.model], content);
        } catch (e) {
          // A plan without this model still answers with its default one
          if (e instanceof Error && /model.{0,40}(not available|not found|not supported|does not have access)|no access to/i.test(e.message)) return await run(ask, null, content);
          throw e;
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
}

export interface ClaudeAuth { loggedIn?: boolean; authMethod?: string; subscriptionType?: string | null }
export const claudePlan = (auth: ClaudeAuth): Plan =>
  auth.authMethod && !['claude.ai', 'oauth_token', 'none'].includes(auth.authMethod) ? 'api' : auth.subscriptionType === 'free' ? 'free' : null;

export function createClaude(data: string): Provider {
  const setup = connector('Claude');
  const auth = async (): Promise<ClaudeAuth> => {
    const done = await once(program(), ['auth', 'status'], { env: env(), timeoutMs: 30_000 }).catch(() => null);
    try {
      return JSON.parse(done?.out ?? '') as ClaudeAuth;
    } catch {
      return {};
    }
  };
  return {
    id: 'claude',
    listens: false,
    run: claudeRunner(join(data, 'work')),
    status: async () => {
      const installed = existsSync(program());
      const found = installed ? await auth() : {};
      return { installed, signedIn: !!found.loggedIn, plan: found.loggedIn ? claudePlan(found) : null };
    },
    install: () => setup.install(installer('curl -fsSL https://claude.ai/install.sh | bash', 'irm https://claude.ai/install.ps1 | iex')),
    signin: () => setup.signin(program(), ['auth', 'login'], env()),
    code: setup.code,
    state: setup.state,
    quota: async () => null,
    resetTime: async () => unknownReset(),
  };
}
