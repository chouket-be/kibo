/** Looks at the chosen folders, of the Drive or of the computer, and studies what arrives there, without being asked. */
import { existsSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, relative, sep } from 'node:path';
import type { ExamSetup, SourceFile, WatchState } from '../src/types/setup';
import { collect, localFolder, type DriveFiles } from './drive';
import { readJson, writeJson } from './json';
import type { Library } from './library';
import { followed, mirrorDir } from './notion-pages';
import { HOME } from './paths';
import type { createPreparer } from './prepare';

/** Below this part of the five-hour window, new files wait: what is left is for studying. */
export const RESERVE = 20;
const NEWS = 30;

interface Seen { size: number; mtime: number; sourceId?: string; done: boolean }
interface Doc {
  courseId: string;
  url: string;
  folders?: string[];
  mtime: number;
  fetched?: number;
  fetchedAt?: number;
  sourceId?: string;
}
interface Manifest {
  files: Record<string, Seen>;
  google: Record<string, Doc>;
  /** Courses whose new files are not yet placed in chapters. */
  todo: string[];
  news: { at: number; courseId: string; sourceId: string; name: string; kind: 'added' | 'replaced' }[];
}

export interface Watched {
  library: Library;
  preparer: ReturnType<typeof createPreparer>;
  /** Percent left of the five-hour window; null when it cannot be read. */
  quota: () => Promise<number | null>;
  /** Takes what another device has already done before looking. */
  before?: () => void | Promise<void>;
  /** Copies the followed Notion pages before they are looked at. Returns what it could not read. */
  mirror?: (folders: string[]) => Promise<string[]>;
  onChange?: () => void;
  onPlanned?: (courseId: string) => void;
  /** Where the folders of the computer live. */
  home?: string;
}

export function createWatcher({ library, preparer, quota, before, mirror, onChange, onPlanned, home = HOME }: Watched) {
  const path = join(library.data, 'drive-manifest.json');
  const load = (): Manifest => ({ files: {}, google: {}, todo: [], news: [], ...readJson<Partial<Manifest>>(path, {}) });
  const status: Pick<WatchState, 'waiting' | 'error' | 'left' | 'checking'> = { checking: false, waiting: null, error: undefined, left: [] };

  /** One at a time: two plans of the same course written together would lose one. */
  let queue: Promise<unknown> = Promise.resolve();
  function exclusive<T>(job: () => Promise<T>): Promise<T> {
    const next = queue.then(job, job);
    queue = next.catch(() => {});
    return next;
  }

  const root = () => {
    const drive = library.settings().drive;
    return drive && existsSync(drive) ? realpathSync(drive) : null;
  };

  /** A file already known by another path keeps its source. */
  const used = (m: Manifest, courseId: string, sourceId: string) =>
    Object.entries(m.files).some(([k, v]) => k.startsWith(`${courseId}/`) && v.sourceId === sourceId) ||
    Object.values(m.google).some((d) => d.courseId === courseId && d.sourceId === sourceId);

  function todo(m: Manifest, courseId: string) {
    if (!m.todo.includes(courseId)) m.todo.push(courseId);
  }

  /** `settle` waits for a second look at a file, in case it is still being copied. */
  function look(m: Manifest, exam: ExamSetup, drive: string | null, settle: boolean, left: string[]) {
    // What is no longer chosen is forgotten: choosing it again takes it again
    for (const key of Object.keys(m.files))
      if (key.startsWith(`${exam.id}/`) && !exam.folders.some((f) => key.startsWith(`${exam.id}/${f}/`))) delete m.files[key];
    for (const folder of exam.folders) {
      let found: DriveFiles, base: string;
      // A full path is a folder of the computer, the others are inside the Drive
      const local = isAbsolute(folder);
      const page = followed(folder);
      try {
        if (page) {
          base = mirrorDir(library.data, page);
          found = collect(base, '', 500, true);
        } else if (local) {
          localFolder(folder, library.data, home);
          base = realpathSync(folder);
          found = collect(base, '', 500, true);
        } else {
          base = drive!;
          found = collect(base, folder);
        }
      } catch {
        left.push(page ? `${folder.slice(folder.indexOf('/') + 1)} : page Notion pas encore lue` : `${folder} : dossier introuvable${local ? '' : ' dans le Drive'}`);
        continue;
      }
      left.push(...found.left);
      for (const file of found.files) {
        const path = relative(base, file).split(sep).join('/');
        take(m, exam.id, `${exam.id}/${local || page ? `${folder}/` : ''}${path}`, file, settle);
      }
      const foundLinks = new Set(found.google.map((doc) => doc.url));
      for (const doc of Object.values(m.google))
        if (doc.courseId === exam.id && doc.folders?.includes(folder) && !foundLinks.has(doc.url)) doc.folders = doc.folders.filter((f) => f !== folder);
      for (const doc of found.google) {
        const key = `${exam.id} ${doc.url}`;
        const known = m.google[key];
        m.google[key] = {
          ...known,
          courseId: exam.id,
          url: doc.url,
          folders: [...new Set([...(known?.folders ?? []), folder])],
          mtime: statSync(doc.path).mtimeMs,
        };
      }
      if (found.google.length) library.saveLinks(exam.id, found.google.map((g) => ({ title: g.name, url: g.url })));
    }
  }

  function take(m: Manifest, courseId: string, key: string, file: string, settle: boolean) {
    const { size, mtimeMs: mtime } = statSync(file);
    const seen = m.files[key];
    const moved = !seen || seen.size !== size || seen.mtime !== mtime;
    if (!moved && seen.done) return;
    if (moved && settle) {
      m.files[key] = { size, mtime, sourceId: seen?.sourceId, done: false };
      return;
    }
    const known = new Set(library.sources(courseId).map((s) => s.id));
    // Removed in Sprint by the student: a new version of it does not bring it back
    if (seen?.sourceId && !known.has(seen.sourceId)) {
      m.files[key] = { size, mtime, sourceId: seen.sourceId, done: true };
      return;
    }
    const source = library.addSourceFile(courseId, basename(file), file, 'drive');
    m.files[key] = { size, mtime, sourceId: source?.id, done: true };
    if (source) changed(m, courseId, seen?.sourceId, source, known.has(source.id), settle);
  }

  /** Records what a file brought, and puts it in the place of its earlier version. */
  function changed(m: Manifest, courseId: string, oldId: string | undefined, source: SourceFile, known: boolean, tell: boolean) {
    const replaces = !!oldId && oldId !== source.id;
    if (replaces && !used(m, courseId, oldId)) library.replaceSource(courseId, oldId, source.id);
    if (known && !replaces) return;
    todo(m, courseId);
    if (tell) m.news = [{ at: Date.now(), courseId, sourceId: source.id, name: source.name, kind: replaces ? ('replaced' as const) : ('added' as const) }, ...m.news.filter((n) => n.courseId !== courseId || n.sourceId !== oldId)].slice(0, NEWS);
  }

  /** Places the new files in chapters and has them written. */
  async function study(m: Manifest) {
    status.error = undefined;
    status.waiting = null;
    if (!m.todo.length) return;
    const window = await quota();
    if (window !== null && window < RESERVE) {
      status.waiting = 'quota';
      return;
    }
    for (const id of [...m.todo]) {
      const exam = library.settings().exams.find((e) => e.id === id);
      try {
        if (exam && library.sources(id).length) {
          await preparer.outline(exam);
          onPlanned?.(id);
        }
        m.todo = m.todo.filter((x) => x !== id);
      } catch (e) {
        status.waiting = 'error';
        status.error = (e as Error).message;
      }
    }
    onChange?.();
    preparer.start();
  }

  const scan = () =>
    exclusive(async () => {
      await before?.();
      const drive = root();
      // Until the setup is finished, the student is the one choosing
      if (library.settings().step !== 'done') return;
      status.checking = true;
      const m = load(), left: string[] = [];
      try {
        const unread = (await mirror?.(library.settings().exams.flatMap((e) => e.folders))) ?? [];
        for (const exam of library.settings().exams) look(m, exam, drive, true, left);
        status.left = [...unread, ...left];
        writeJson(path, m);
        await study(m);
      } finally {
        status.checking = false;
        writeJson(path, m);
      }
    });

  const follows = (doc: Doc, exam: ExamSetup) => doc.courseId === exam.id && doc.folders?.some((folder) => exam.folders.includes(folder));

  /** Documents the check of the course pages brought: studied like those of a followed folder. */
  const arrived = (found: { courseId: string; files: SourceFile[] }[]) =>
    exclusive(async () => {
      if (!found.some((f) => f.files.length)) return;
      const m = load();
      for (const { courseId, files } of found) for (const file of files) changed(m, courseId, undefined, file, false, true);
      writeJson(path, m);
      await study(m);
      writeJson(path, m);
    });

  return {
    scan,
    arrived,
    exclusive,
    /** For the setup screens: the student has just chosen these folders and is waiting. */
    take(exam: ExamSetup, drive = root()) {
      const m = load(), left: string[] = [];
      look(m, exam, drive, false, left);
      status.left = left;
      writeJson(path, m);
    },
    googlePending(courseId: string, refresh = false) {
      const exam = library.settings().exams.find((e) => e.id === courseId);
      if (!exam) return [];
      const known = new Set(library.sources(courseId).map((s) => s.id));
      return Object.values(load().google).filter((d) => follows(d, exam) && (!d.sourceId || known.has(d.sourceId)) && (refresh || d.fetched !== d.mtime));
    },
    googleFetched(courseId: string, url: string, sourceId: string, mtime: number) {
      const m = load();
      const doc = m.google[`${courseId} ${url}`];
      const exam = library.settings().exams.find((e) => e.id === courseId);
      const source = library.sources(courseId).find((s) => s.id === sourceId);
      if (!doc || !exam || !follows(doc, exam) || !source) return false;
      const old = doc.sourceId;
      Object.assign(doc, { sourceId, fetched: mtime, fetchedAt: Date.now() });
      changed(m, courseId, old, source, old === sourceId, true);
      writeJson(path, m);
      return true;
    },
    seen() {
      writeJson(path, { ...load(), news: [] });
    },
    state(): WatchState {
      const m = load();
      const { exams } = library.settings();
      return {
        ...status,
        news: m.news.map((n) => {
          const outline = library.outline(n.courseId);
          const chapter = outline.chapters.find((c) => c.files.includes(n.sourceId));
          const where = chapter?.title ?? (outline.examFiles.includes(n.sourceId) ? 'annales' : outline.ignored?.includes(n.sourceId) ? 'écarté (administratif)' : '');
          return { at: n.at, course: exams.find((e) => e.id === n.courseId)?.title ?? '', name: n.name, kind: n.kind, where };
        }),
        google: exams.flatMap((e) => {
          const docs = Object.values(m.google).filter((d) => follows(d, e));
          if (!docs.length) return [];
          const known = new Set(library.sources(e.id).map((s) => s.id));
          let count = 0, last = 0, eligible = false;
          for (const d of docs) {
            if (d.sourceId && !known.has(d.sourceId)) continue;
            eligible = true;
            if (d.fetched !== d.mtime) count++;
            last = Math.max(last, d.fetchedAt ?? 0);
          }
          return eligible ? [{ courseId: e.id, title: e.title, count, lastFetchedAt: last ? new Date(last).toISOString() : null }] : [];
        }),
      };
    },
  };
}
export type Watcher = ReturnType<typeof createWatcher>;
