/**
 * Google Drive where Google ships no application (Linux): rclone copies a folder of this computer to
 * the student's Drive and back. The access is Chouket's, limited to the files Kibo itself created
 * (`drive.file`), and its token stays on this computer.
 */
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { connector, locate, once } from './agents/cli';
import { HOME } from './paths';

// A desktop application cannot keep a secret: Google does not count this one as confidential
const CLIENT_ID = '119429348114-r90kcj9hfafbktgucmnp5t16kgonko8n.apps.googleusercontent.com';
const CLIENT_SECRET = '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';
const REMOTE = 'kibo:';

export function createGoogle(data: string, onConnected: () => void) {
  /** A copy of what is in the Drive: what the student has stays in `data`. */
  const mirror = join(data, 'google-drive');
  const config = join(data, 'rclone.conf');
  const binary = () =>
    locate('rclone', process.env.SPRINT_RCLONE, [join(HOME, '.local/bin'), join(homedir(), '.local/share/mise/shims'), '/usr/bin', '/usr/local/bin']);
  const signIn = connector('rclone');

  async function copy(from: string, to: string) {
    const done = await once(binary(), ['copy', from, to, '--config', config, '--exclude', '*.tmp', '--retries', '1', '--contimeout', '15s'], { timeoutMs: 600_000 });
    if (done.code !== 0) throw new Error(`rclone : ${done.err.trim().split('\n').pop() || 'la copie a échoué'}`);
  }

  return {
    mirror,
    state: () => ({ installed: existsSync(binary()), ...signIn.state() }),
    /** Opens the browser for the student to allow the access. */
    connect() {
      mkdirSync(mirror, { recursive: true });
      signIn.signin(binary(), ['config', 'create', 'kibo', 'drive', 'client_id', CLIENT_ID, 'client_secret', CLIENT_SECRET, 'scope', 'drive.file', '--config', config], undefined, onConnected);
    },
    forget: () => rmSync(config, { force: true }),
    pull: () => copy(REMOTE, mirror),
    push: () => copy(mirror, REMOTE),
  };
}
