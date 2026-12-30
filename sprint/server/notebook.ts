/**
 * The notebook « Kibo » that Goodnotes, Notability or any other application backs up as a PDF to a cloud. The pages
 * that were not there at the last look are saved like pages the student adds themselves.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { platform } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { getDocumentProxy } from 'unpdf';
import { renderPages } from './agents/pages';
import { detectDrive } from './drive';
import { HOME } from './paths';
import type { Store } from './store';

const exec = promisify(execFile);
/** « Sprint » is the name the earlier exam tool asked for. */
const NAMES = ['kibo.pdf', 'sprint.pdf'];
/** Where the applications put their backup, inside a service's folder or remote. */
const FOLDERS = ['GoodNotes', 'Goodnotes', 'Notability', 'Apps/Goodnotes 6', 'Apps/GoodNotes 5'];
const LOOKED_AT = 15;
const SEARCH_AGAIN = 5 * 60_000;

/** The folders of the cloud services on this computer, the one the student chose for Kibo first. */
function cloudRoots(chosen: string | null): string[] {
  const under = (dir: string, match: RegExp) => (existsSync(dir) ? readdirSync(dir).filter((d) => match.test(d)).map((d) => join(dir, d)) : []);
  const mac = platform() === 'darwin' ? under(join(HOME, 'Library/CloudStorage'), /^(OneDrive|Dropbox)/) : [];
  return [...new Set([chosen, detectDrive(), ...under(HOME, /^(OneDrive|Dropbox)/), ...mac].filter((r): r is string => !!r && existsSync(r)))];
}

interface Found { key: string; stamp: string; modified: number; get: (to: string) => Promise<string> }
/** `pages`: by number, what each looked like and the picture saved of it. `known`: every look already seen. */
interface Seen { stamp: string; known: string[]; pages: Record<number, { hash: string; id?: string }>; arrived: { id: string; at: number }[]; replaced: Record<string, string> }
export interface Pull { state: 'missing' | 'found'; pages: string[]; replaced: Record<string, string> }

/** Folders of a few levels only: a whole cloud is too big to walk every few seconds. */
function inFolder(dir: string, depth: number): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const path = join(dir, d.name);
    if (d.isDirectory()) return depth > 0 && !d.name.startsWith('.') ? inFolder(path, depth - 1) : [];
    return NAMES.includes(d.name.toLowerCase()) ? [path] : [];
  });
}

/** `first`: the number, from 0, of the first page given. */
export interface Rendered { first: number; pages: Buffer[] }

async function lastPages(path: string): Promise<Rendered> {
  const count = (await getDocumentProxy(new Uint8Array(readFileSync(path)))).numPages;
  const first = Math.max(0, count - LOOKED_AT);
  return { first, pages: (await renderPages(path, first + 1, count, dirname(path), 2.5)).map((f) => readFileSync(f)) };
}

export function createNotebook(store: Store, o: { roots?: () => string[]; rclone?: string; render?: (path: string) => Promise<Rendered> } = {}) {
  const roots = o.roots ?? (() => cloudRoots(store.readJson<{ drive?: string | null }>('settings.json', {}).drive ?? null));
  const binary = o.rclone ?? 'rclone';
  const render = o.render ?? lastPages;
  const rclone = async (...args: string[]) => (await exec(binary, args, { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 })).stdout;

  function local(): Found | null {
    const files = roots()
      .flatMap((root) => [...inFolder(root, 0), ...FOLDERS.flatMap((f) => inFolder(join(root, f), 3))])
      .map((path) => ({ path, info: statSync(path) }))
      .sort((a, b) => b.info.mtimeMs - a.info.mtimeMs);
    const [file] = files;
    return file ? { key: file.path, stamp: `${file.path}:${file.info.mtimeMs}:${file.info.size}`, modified: file.info.mtimeMs, get: async (to) => (copyFileSync(file.path, to), to) } : null;
  }

  // Asking a remote is slow: once the notebook is found, only its folder is listed again
  let at = '', searched = 0;
  async function remote(): Promise<Found | null> {
    if (!at && Date.now() - searched < SEARCH_AGAIN) return null;
    const list = async (folder: string) =>
      (JSON.parse(await rclone('lsjson', '-R', '--files-only', '--ignore-case', ...NAMES.flatMap((n) => ['--include', n]), folder).catch(() => '[]')) as { Path: string; Size: number; ModTime: string }[])
        .map((f) => ({ ...f, folder }));
    const places = at ? [at] : (await rclone('listremotes').catch(() => '')).split('\n').filter(Boolean).flatMap((r) => ['GoodNotes', 'Notability'].map((f) => `${r.trim()}${f}`));
    searched = Date.now();
    const [file] = (await Promise.all(places.map(list))).flat().sort((a, b) => b.ModTime.localeCompare(a.ModTime));
    at = file?.folder ?? '';
    if (!file) return null;
    const key = `${file.folder}/${file.Path}`;
    return {
      key,
      stamp: `${key}:${file.ModTime}:${file.Size}`,
      modified: Date.parse(file.ModTime),
      get: async (to) => (await rclone('copyto', key, to), to),
    };
  }

  async function look(since: number): Promise<Pull['state']> {
    const found = local() ?? (await remote());
    if (!found) return 'missing';
    const seen = store.readJson<Seen | null>('notebook.json', null);
    if (seen?.stamp === found.stamp) return 'found';
    const dir = mkdtempSync(store.file('notebook-'));
    try {
      // A copy, so that nothing is read from a file the service is rewriting
      const path = await found.get(join(dir, 'in.pdf'));
      const { first, pages } = await render(path);
      const hashes = pages.map((p) => createHash('sha1').update(p).digest('hex'));
      const fresh = seen
        ? hashes.flatMap((h, i) => (seen.known.includes(h) ? [] : [i])).slice(-4)
        : found.modified > since && pages.length ? [pages.length - 1] : [];
      const next: Seen = {
        stamp: found.stamp,
        known: [...new Set([...(seen?.known ?? []), ...hashes])].slice(-500),
        pages: Object.fromEntries(hashes.map((hash, i) => [first + i, seen?.pages[first + i]?.hash === hash ? seen.pages[first + i] : { hash }])),
        arrived: (seen?.arrived ?? []).slice(-40),
        replaced: { ...seen?.replaced },
      };
      for (const i of fresh) {
        const id = store.saveImage(pages[i])?.id;
        if (!id) continue;
        next.pages[first + i] = { hash: hashes[i], id };
        next.arrived.push({ id, at: Date.now() });
        // Same place, and what was there is nowhere else: the same page, written further
        const before = seen?.pages[first + i];
        if (!before?.id || hashes.includes(before.hash)) continue;
        for (const [from, to] of Object.entries(next.replaced)) if (to === before.id) next.replaced[from] = id;
        next.replaced[before.id] = id;
      }
      store.writeJson('notebook.json', next);
      if (fresh.length) store.log('notebook', { pages: fresh.length });
    } catch (e) {
      // A file half copied: the next look finds it whole
      store.log('error', { where: 'notebook', message: (e as Error).message });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    return 'found';
  }

  // One look at a time: two would save the same page twice
  let running: Promise<Pull['state']> | null = null;
  /** The pages that arrived since a question was opened, each in its latest version. */
  async function pull(since: number): Promise<Pull> {
    const state = await (running ??= look(since).finally(() => (running = null)));
    const seen = store.readJson<Seen | null>('notebook.json', null);
    const replaced = seen?.replaced ?? {};
    return { state, pages: (seen?.arrived ?? []).filter((p) => p.at >= since && !replaced[p.id]).map((p) => p.id), replaced };
  }

  return { pull };
}
