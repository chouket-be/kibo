import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { platform } from 'node:os';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DOCUMENTS, extensionOf } from './extract';
import { MEDIA } from './media';
import { HOME } from './paths';

/** The folder Google Drive for desktop creates. Its name follows the language of the account. */
export function detectDrive(home = HOME): string | null {
  if (process.env.SPRINT_DRIVE) return existsSync(process.env.SPRINT_DRIVE) ? process.env.SPRINT_DRIVE : null;
  // Drive for desktop on Windows is a drive letter of its own
  if (platform() === 'win32') {
    for (const letter of 'GHIJKLMNDEF')
      for (const name of ['My Drive', 'Mon Drive', 'Mijn Drive']) if (existsSync(`${letter}:\\${name}`)) return `${letter}:\\${name}`;
    return null;
  }
  const cloud = join(home, 'Library/CloudStorage');
  if (platform() !== 'darwin' || !existsSync(cloud)) return null;
  for (const account of readdirSync(cloud).filter((d) => d.startsWith('GoogleDrive-'))) {
    const root = join(cloud, account);
    const mine = readdirSync(root).find((d) => /^(My Drive|Mon Drive|Mijn Drive)$/i.test(d));
    if (mine) return join(root, mine);
  }
  return null;
}

export interface Cloud { id: 'onedrive' | 'dropbox' | 'icloud'; name: string; path: string }

const under = (dir: string, match: RegExp) => (existsSync(dir) ? readdirSync(dir).filter((d) => match.test(d)) : []);

/** The folders the other cloud services keep in sync on this computer. */
export function detectClouds(home = HOME, os: string = platform()): Cloud[] {
  const storage = join(home, 'Library/CloudStorage');
  const icloud = os === 'darwin' ? join(home, 'Library/Mobile Documents/com~apple~CloudDocs') : os === 'win32' ? join(home, 'iCloudDrive') : '';
  const found: Cloud[] = [];
  const places = [home, ...(os === 'darwin' ? [storage] : [])];
  for (const [id, match] of [['onedrive', /^OneDrive/], ['dropbox', /^Dropbox/]] as const)
    for (const dir of places)
      for (const name of under(dir, match)) found.push({ id, name: name.replace(/-Personal$/, '').replace(/^(OneDrive|Dropbox)-/, '$1 - '), path: join(dir, name) });
  if (icloud) found.push({ id: 'icloud', name: 'iCloud Drive', path: icloud });
  // macOS also leaves a link to the same folder in the home directory
  const seen = new Set<string>();
  return found.filter((c) => {
    if (!statSync(c.path, { throwIfNoEntry: false })?.isDirectory()) return false;
    const real = realpathSync(c.path);
    return !seen.has(real) && !!seen.add(real);
  });
}

/** The vaults Obsidian knows of on this computer. */
export function obsidianVaults(home = HOME, os: string = platform()): { name: string; path: string }[] {
  const configs = os === 'darwin' ? ['Library/Application Support/obsidian'] : os === 'win32' ? ['AppData/Roaming/obsidian'] : ['.config/obsidian', '.var/app/md.obsidian.Obsidian/config/obsidian'];
  const paths = configs.flatMap((dir) => {
    try {
      const { vaults } = JSON.parse(readFileSync(join(home, dir, 'obsidian.json'), 'utf8')) as { vaults?: Record<string, { path?: unknown }> };
      return Object.values(vaults ?? {}).map((v) => v.path);
    } catch {
      return [];
    }
  });
  return [...new Set(paths)]
    .filter((p): p is string => typeof p === 'string' && !!statSync(p, { throwIfNoEntry: false })?.isDirectory())
    .map((path) => ({ name: basename(path), path }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** A path inside the Drive, never outside it. */
export function inside(root: string, path: string): string {
  const base = realpathSync(root);
  const full = realpathSync(join(base, path));
  if (full !== base && !full.startsWith(base + sep)) throw new Error('Dossier hors du Drive.');
  return full;
}

/** A folder of the computer a course may follow: inside the home directory, not hidden, not Sprint's own. */
export function localFolder(path: string, data: string, home = HOME): void {
  const within = (a: string, b: string) => {
    const r = relative(a, b);
    return !r || (r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r));
  };
  const ordinary = (p: string, h: string, d: string) =>
    p !== h && within(h, p) && !relative(h, p).split(sep).some((part) => part.startsWith('.')) && !within(d, p) && !within(p, d);
  const real = (p: string) => (existsSync(p) ? realpathSync(p) : resolve(p));
  // Both as written and where it really leads
  if (!ordinary(resolve(path), resolve(home), resolve(data)) || (existsSync(path) && !ordinary(realpathSync(path), real(home), real(data))))
    throw new Error('Choisis un dossier de tes documents : ni tout ton dossier personnel, ni un dossier caché ou celui de Tiwi.');
}

export const listFolders = (root: string, path: string): string[] =>
  readdirSync(inside(root, path), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !(path === '' && (d.name === 'Tiwi' || d.name === 'Kibo')))
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, 'fr'));

export interface DriveFiles {
  files: string[];
  /** Google Docs and Slides are only shortcuts on the Mac: the browser fetches them. */
  google: { name: string; url: string; path: string }[];
  /** What was not taken, to be told to the student. */
  left: string[];
}

/** `contained` refuses links that lead out of the folder: Drive shortcuts need them, a folder of the computer does not. */
export function collect(root: string, path: string, limit = 500, contained = false): DriveFiles {
  const out: DriveFiles = { files: [], google: [], left: [] };
  let full = false;
  const walk = (dir: string, rel: string, depth: number) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (full) return;
      const at = join(dir, d.name), name = rel ? `${rel}/${d.name}` : d.name;
      if (d.name.startsWith('.') || d.name === 'node_modules' || (contained && d.isSymbolicLink())) continue;
      if (d.isDirectory()) {
        if (depth < 8) walk(at, name, depth + 1);
        else out.left.push(name);
        continue;
      }
      const shortcut = /\.(gdoc|gslides)$/i.test(d.name);
      if (!shortcut && !DOCUMENTS.includes(extensionOf(d.name))) continue;
      if (out.files.length + out.google.length >= limit) {
        full = true;
        out.left.push(`${path || basename(root)} : plus de ${limit} fichiers, les suivants ne sont pas pris`);
      } else if (shortcut) {
        try {
          const id = (JSON.parse(readFileSync(at, 'utf8')) as { doc_id?: string }).doc_id;
          if (id) out.google.push({ name: d.name.replace(/\.\w+$/, ''), url: `https://docs.google.com/${/gdoc$/i.test(d.name) ? 'document' : 'presentation'}/d/${id}/edit`, path: at });
        } catch {
          out.left.push(`${name} : raccourci Google illisible`);
        }
      } else if (statSync(at).size < (MEDIA.includes(extensionOf(d.name)) ? 3072 : 100) * 1024 * 1024) out.files.push(at);
      else out.left.push(`${name} : trop lourd`);
    }
  };
  walk(inside(root, path), path, 0);
  return out;
}

const safe = (name: string) => name.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/^[. ]+/, '').trim().slice(0, 80) || 'Cours';

/** Writes what Sprint produced into its own folder of the Drive. Nothing outside it is ever touched. */
export function exportToDrive(root: string, courses: { code: string; files: Record<string, string> }[]): number {
  let written = 0;
  for (const c of courses) {
    const dir = join(realpathSync(root), 'Tiwi', safe(c.code));
    mkdirSync(dir, { recursive: true });
    for (const [name, text] of Object.entries(c.files)) {
      const file = join(dir, `${safe(name)}.md`);
      // Same name every time: the notebook that uses it follows the changes
      if (existsSync(file) && readFileSync(file, 'utf8') === text) continue;
      writeFileSync(file, text);
      written++;
    }
  }
  return written;
}
