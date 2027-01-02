/**
 * Keeps a copy of the student's session in their own Google Drive, and takes back what another
 * of their devices wrote there. No server of ours holds anything. Keys, the browser profile and
 * the original videos stay on the device.
 */
import { randomUUID } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mergeStates } from '../src/store/merge';
import type { StudyPersistedState } from '../src/store/state';
import type { Settings } from '../src/types/setup';
import { extensionOf } from './extract';
import { readJson } from './json';
import { type Fix, mergeFixes } from './knowledge';
import { MEDIA } from './media';

export const backupDir = (drive: string) => join(drive, 'Tiwi', 'Sauvegarde');
/** Where the session was saved before the application was renamed. */
const formerDir = (drive: string) => join(drive, 'Kibo', 'Sauvegarde');

/**
 * Takes the former session over, once: merging it at every look would bring back what was removed since.
 * It is left as it is, for the devices not updated yet.
 */
function adopt(drive: string): string {
  const remote = backupDir(drive), former = formerDir(drive);
  if (!existsSync(remote) && existsSync(former)) {
    mkdirSync(dirname(remote), { recursive: true });
    const staging = mkdtempSync(`${remote}.tmp-`);
    try {
      cpSync(former, staging, { recursive: true, preserveTimestamps: true });
      renameSync(staging, remote);
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }
  return remote;
}

const windowFile = (data: string) => join(data, 'window.json');

/** The window's whole backup, as it sent it: its courses and its progress are nowhere else in `data`. */
export function keepWindow(data: string, bytes: Buffer) {
  writeFileSync(`${windowFile(data)}.tmp`, bytes);
  renameSync(`${windowFile(data)}.tmp`, windowFile(data));
}

/** That backup, for a window that lost its storage. */
export const readWindow = (data: string) => (existsSync(windowFile(data)) ? readFileSync(windowFile(data), 'utf8') : null);

/** The courses of a backup and the chapters typed in them. */
const held = (path: string) =>
  (json<{ catalog?: { courses: { id: string; chapters: { id: string; handWritten?: boolean }[] }[] } }>(path)?.catalog?.courses ?? []).flatMap((c) =>
    [c.id, ...c.chapters.filter((ch) => ch.handWritten).map((ch) => `${c.id}/${ch.id}`)]);

/**
 * Puts that backup in the Drive, for the student to restore by hand. One file per computer:
 * an empty second computer cannot overwrite the first. A copy holding a course or a typed chapter that the
 * new one lacks, as after a window emptied or moved, is kept beside it.
 */
export function copyWindow(data: string, drive: string): boolean {
  const from = windowFile(data);
  if (!existsSync(from)) return false;
  const idFile = join(data, 'window.id');
  if (!existsSync(idFile)) writeFileSync(idFile, randomUUID());
  const to = join(drive, 'Tiwi', 'Copies', `tiwi-${readFileSync(idFile, 'utf8')}.json`);
  if (existsSync(to)) {
    if (readFileSync(from).equals(readFileSync(to))) return false;
    const sent = new Set(held(from));
    if (held(to).some((key) => !sent.has(key))) renameSync(to, `${to.slice(0, -'.json'.length)}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  }
  put(from, to);
  return true;
}

/** What a second device needs to carry on; apart from the window's copy, nothing else ever leaves this one. */
const FOLDERS = ['courses', 'summaries', 'notes'];
const FILES = ['exercises.json'];
const MAX_SIZE = 50 * 1024 * 1024;

function walk(root: string, path: string, into: Set<string>) {
  const full = join(root, path);
  if (!existsSync(full)) return;
  const stat = lstatSync(full);
  if (stat.isDirectory()) for (const name of readdirSync(full)) walk(root, join(path, name), into);
  else if (stat.isFile() && !path.endsWith('.tmp') && stat.size < MAX_SIZE && !MEDIA.includes(extensionOf(path))) into.add(path);
}

/** Written whole or not at all, with the date of the change it carries. */
function put(from: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, `${to}.tmp`);
  renameSync(`${to}.tmp`, to);
  const { atime, mtime } = statSync(from);
  utimesSync(to, atime, mtime);
}

const json = <T>(path: string) => readJson<T | null>(path, null);
const write = (path: string, value: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(value));
  renameSync(`${path}.tmp`, path);
};
// File systems of synced folders do not all keep milliseconds
const newer = (a: string, b: string) => statSync(a).mtimeMs - statSync(b).mtimeMs > 2000;

export function syncSession(data: string, drive: string): { received: number; sent: number } {
  const remote = adopt(drive);
  mkdirSync(remote, { recursive: true });
  let received = 0, sent = 0;
  const receive = (path: string) => (put(join(remote, path), join(data, path)), received++);
  const send = (path: string) => (put(join(data, path), join(remote, path)), sent++);

  const paths = new Set<string>();
  for (const root of [data, remote]) for (const path of [...FOLDERS, ...FILES]) walk(root, path, paths);
  for (const path of paths) {
    const here = join(data, path), there = join(remote, path);
    if (!existsSync(here)) receive(path);
    else if (!existsSync(there)) send(path);
    else if (!readFileSync(here).equals(readFileSync(there))) {
      if (newer(there, here)) receive(path);
      else send(path);
    }
  }

  // Progress is merged entry by entry: two devices used the same day both keep their answers
  const mine = json<StudyPersistedState>(join(data, 'progress.json'));
  const theirs = json<StudyPersistedState>(join(remote, 'progress.json'));
  if (mine || theirs) {
    const merged = mine && theirs ? mergeStates(mine, theirs) : { state: (mine ?? theirs)!, localChanged: !mine, remoteChanged: !theirs };
    if (merged.localChanged) write(join(data, 'progress.json'), merged.state), received++;
    if (merged.remoteChanged) write(join(remote, 'progress.json'), merged.state), sent++;
  }

  const ours = join(data, 'learner.json'), other = join(remote, 'learner.json');
  const kept = json<Record<string, Fix[]>>(ours), theirsFixes = json<Record<string, Fix[]>>(other);
  if (kept || theirsFixes) {
    const merged = kept && theirsFixes && newer(ours, other) ? mergeFixes(theirsFixes, kept) : mergeFixes(kept ?? {}, theirsFixes ?? {});
    const same = (x: unknown) => JSON.stringify(x) === JSON.stringify(merged);
    if (!same(kept)) write(ours, merged), received++;
    if (!same(theirsFixes)) write(other, merged), sent++;
  }

  // Courses and exam dates follow the latest change; the Drive's place, the assistant and the check at launch belong to each device
  const local = join(data, 'settings.json'), shared = join(remote, 'settings.json');
  const here = json<Settings>(local), there = json<Settings>(shared);
  if (there?.exams.length && (!here?.exams.length || newer(shared, local))) {
    // Signed in on one computer is not signed in on the other
    // What is not set here stays unset: `undefined` is not written
    write(local, { ...there, drive, ...(here?.agent && { agent: here.agent }), webCheck: here?.webCheck });
    const { atime, mtime } = statSync(shared);
    utimesSync(local, atime, mtime);
    received++;
  } else if (here?.exams.length && (!there || newer(local, shared))) {
    write(shared, { ...here, drive: null });
    const { atime, mtime } = statSync(local);
    utimesSync(shared, atime, mtime);
    sent++;
  }
  return { received, sent };
}

/** A session that another device left in this Drive. */
export function savedSession(drive: string): { courses: string[] } | null {
  const remote = backupDir(drive);
  const found = json<Settings>(join(existsSync(remote) ? remote : formerDir(drive), 'settings.json'));
  return found?.exams.length && found.step === 'done' ? { courses: found.exams.map((e) => e.title) } : null;
}
