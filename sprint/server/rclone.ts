/**
 * Google Drive where Google ships no application (Linux): rclone copies a folder of this computer to
 * the student's Drive and back. The access is Chouket's, limited to the files Tiwi itself created
 * (`drive.file`), and its token stays on this computer.
 */
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { connector, locate, once } from './agents/cli';
import { HOME } from './paths';

// A desktop application cannot keep a secret: Google does not count this one as confidential
const CLIENT_ID = '119429348114-r90kcj9hfafbktgucmnp5t16kgonko8n.apps.googleusercontent.com';
const CLIENT_SECRET = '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';

// What the browser shows once the student has answered, in the colours of the design tokens. One line: rclone keeps it in its file.
const PAGE = [
  '<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Tiwi</title>',
  '<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:light-dark(#FCF5E7,#063136);color:light-dark(#0E393E,#FFF1D9)}',
  'main{max-width:28rem;margin:1rem;padding:2rem;border-radius:16px;background:light-dark(#FFFCF6,#103F44);text-align:center}h1{font:600 1.6rem/1.25 Georgia,serif}</style>',
  '<main>{{ if .OK }}<h1>Google Drive est relié</h1><p>Tu peux fermer cette page. Retourne dans Tiwi.</p>',
  '{{ else }}<h1>Google Drive n’est pas relié</h1><p>Retourne dans Tiwi et clique à nouveau sur « Google Drive ».</p><p>{{ .Name }} {{ .Description }}</p>{{ end }}</main></html>',
].join('');

export function createGoogle(data: string, onConnected: () => void) {
  /** A copy of what is in the Drive: what the student has stays in `data`. */
  const mirror = join(data, 'google-drive');
  const config = join(data, 'rclone.conf');
  const binary = () =>
    locate('rclone', process.env.SPRINT_RCLONE, [join(HOME, '.local/bin'), join(homedir(), '.local/share/mise/shims'), '/usr/bin', '/usr/local/bin']);
  const signIn = connector('rclone');
  /** An access given before the application was renamed keeps the name it was saved under, and its token. */
  const remote = () => (existsSync(config) && /^\[kibo\]/m.test(readFileSync(config, 'utf8')) ? 'kibo' : 'tiwi');

  async function copy(from: string, to: string, ...more: string[]) {
    const done = await once(binary(), ['copy', from, to, '--config', config, '--exclude', '*.tmp', ...more, '--retries', '1', '--contimeout', '15s'], { timeoutMs: 600_000 });
    if (done.code !== 0) throw new Error(`rclone : ${done.err.trim().split('\n').pop() || 'la copie a échoué'}`);
  }

  return {
    mirror,
    state: () => ({ installed: existsSync(binary()), ...signIn.state() }),
    /** Opens the browser for the student to allow the access. */
    connect() {
      mkdirSync(mirror, { recursive: true });
      signIn.signin(binary(), ['config', 'create', remote(), 'drive', 'client_id', CLIENT_ID, 'client_secret', CLIENT_SECRET, 'scope', 'drive.file', 'config_template', PAGE, '--config', config], undefined, onConnected);
    },
    forget: () => rmSync(config, { force: true }),
    pull: () => copy(`${remote()}:`, mirror),
    // The former folder is only read: devices not updated yet still write in it
    push: () => copy(mirror, `${remote()}:`, '--exclude', '/Kibo/**'),
  };
}
