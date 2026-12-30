import { mkdirSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

export const HOME = process.env.SPRINT_HOME ?? homedir();
/** Everything that belongs to the student. Replacing the application never touches it. */
export const DATA =
  process.env.SPRINT_DATA ??
  (platform() === 'darwin' ? join(HOME, 'Library/Application Support/Sprint')
  : platform() === 'win32' ? join(process.env.APPDATA ?? join(HOME, 'AppData/Roaming'), 'Sprint')
  : join(HOME, '.local/share/sprint'));
mkdirSync(DATA, { recursive: true });
