import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CourseMeta, Chapter } from '../src/types/course';
import type { ExamSetup, OutlineChapter, Settings, SourceFile } from '../src/types/setup';
import { DOCUMENTS, extensionOf } from './extract';
import { readJson } from './json';

export interface Outline {
  chapters: OutlineChapter[];
  /** Past exams and sample questions: they show the style, they are not a chapter. */
  examFiles: string[];
  /** Administrative files, left out once and not asked about again. */
  ignored?: string[];
  /** The highest chapter number ever given. */
  lastId?: number;
}

/** One link of a course: what it is and whether it was taken. Never shown: it tells a second try what is missing. */
export interface MapEntry {
  url: string;
  title: string;
  section: string;
  kind: string;
  site: string;
  status: 'todo' | 'taken' | 'dead' | 'gesture' | 'skipped';
  /** The last address reached: says why something was not taken. */
  at?: string;
  /** A repository or a folder gives several. */
  sourceIds?: string[];
}

const DEFAULT: Settings = { step: 'welcome', exams: [], day: { start: '09:30', end: '21:30' }, periodStart: '', drive: null };
const ID = /^[a-z0-9-]{1,40}$/;

export function createLibrary(data: string) {
  mkdirSync(data, { recursive: true });
  const json = readJson;
  const writeAtomic = (path: string, text: string) => {
    writeFileSync(`${path}.tmp`, text);
    renameSync(`${path}.tmp`, path);
  };
  const save = (path: string, value: unknown) => writeAtomic(path, JSON.stringify(value));
  const course = (id: string, ...rest: string[]) => {
    if (!ID.test(id)) throw new Error('Cours inconnu.');
    return join(data, 'courses', id, ...rest);
  };
  const folder = (id: string, sub: string) => {
    const dir = course(id, sub);
    mkdirSync(dir, { recursive: true });
    return dir;
  };

  const settings = (): Settings => ({ ...DEFAULT, ...json<Partial<Settings>>(join(data, 'settings.json'), {}) });
  const saveSettings = (patch: Partial<Settings>): Settings => {
    const next = { ...settings(), ...patch };
    if (!next.periodStart && next.exams.length) next.periodStart = new Date().toLocaleDateString('sv');
    for (const e of next.exams) if (!ID.test(e.id)) throw new Error('Cours invalide.');
    save(join(data, 'settings.json'), next);
    return next;
  };

  const sources = (id: string): SourceFile[] => json<SourceFile[]>(course(id, 'sources.json'), []);
  const sourcePath = (id: string, file: SourceFile) => join(folder(id, 'sources'), `${file.id}.${extensionOf(file.name)}`);
  /** The same content is kept once, whatever it was called. */
  function addSource(id: string, name: string, bytes: Buffer, from: SourceFile['from']): SourceFile | null {
    if (!DOCUMENTS.includes(extensionOf(name)) || !bytes.length) return null;
    const hash = createHash('sha1').update(bytes).digest('hex').slice(0, 16);
    const list = sources(id);
    const known = list.find((s) => s.id === hash);
    if (known) return known;
    const file: SourceFile = { id: hash, name: name.replace(/[/\\]/g, '-').slice(-120), from, size: bytes.length };
    writeFileSync(sourcePath(id, file), bytes);
    save(course(id, 'sources.json'), [...sources(id), file]);
    return file;
  }
  /** The same for a file already on disk: a recording is too big to be held in memory. */
  function addSourceFile(id: string, name: string, path: string, from: SourceFile['from']): SourceFile | null {
    const size = statSync(path).size;
    if (!DOCUMENTS.includes(extensionOf(name)) || !size) return null;
    const sha = createHash('sha1');
    const fd = openSync(path, 'r');
    const block = Buffer.alloc(4 * 1024 * 1024);
    for (let n: number; (n = readSync(fd, block, 0, block.length, null)); ) sha.update(block.subarray(0, n));
    closeSync(fd);
    const hash = sha.digest('hex').slice(0, 16);
    const known = sources(id).find((s) => s.id === hash);
    if (known) return known;
    const file: SourceFile = { id: hash, name: name.replace(/[/\\]/g, '-').slice(-120), from, size };
    copyFileSync(path, sourcePath(id, file));
    save(course(id, 'sources.json'), [...sources(id), file]);
    return file;
  }
  function removeSource(id: string, fileId: string) {
    const file = sources(id).find((s) => s.id === fileId);
    if (!file) return;
    rmSync(sourcePath(id, file), { force: true });
    // Its text, and the batches or pieces it was read in
    for (const name of readdirSync(folder(id, 'text'))) if (name.startsWith(`${file.id}.`)) rmSync(join(folder(id, 'text'), name), { force: true });
    save(course(id, 'sources.json'), sources(id).filter((s) => s.id !== fileId));
  }
  /** A new version of a file takes its place wherever the old one was used. */
  function replaceSource(id: string, oldId: string, newId: string) {
    const plan = outline(id);
    const swap = (list: string[]) => [...new Set(list.map((f) => (f === oldId ? newId : f)))];
    if ([...plan.chapters.flatMap((c) => c.files), ...plan.examFiles, ...(plan.ignored ?? [])].includes(oldId))
      saveOutline(id, { ...plan, chapters: plan.chapters.map((c) => ({ ...c, files: swap(c.files) })), examFiles: swap(plan.examFiles), ignored: swap(plan.ignored ?? []) });
    removeSource(id, oldId);
  }
  const links = (id: string) => json<{ title: string; url: string }[]>(course(id, 'links.json'), []);
  const saveLinks = (id: string, list: { title: string; url: string }[]) => {
    folder(id, '');
    save(course(id, 'links.json'), [...new Map([...links(id), ...list].map((l) => [l.url, l])).values()]);
  };

  /** Chapters the student asked to have written again, as `course/chapter`: kept until done, and not copied to the Drive. */
  const rewrites = () => json<string[]>(join(data, 'rewrite.json'), []);
  const saveRewrites = (keys: string[]) => save(join(data, 'rewrite.json'), keys);

  const map = (id: string) => json<MapEntry[]>(course(id, 'map.json'), []);
  const saveMap = (id: string, list: MapEntry[]) => {
    folder(id, '');
    save(course(id, 'map.json'), list);
  };

  const text = (id: string, fileId: string): string | null => {
    const f = join(folder(id, 'text'), `${fileId}.md`);
    return existsSync(f) ? readFileSync(f, 'utf8') : null;
  };
  /** Written whole or not at all: a part of a text would pass for the text. */
  const saveText = (id: string, fileId: string, value: string) => {
    writeAtomic(join(folder(id, 'text'), `${fileId}.md`), value);
  };

  const textWarnings = (id: string, fileId: string): string[] =>
    json<string[]>(join(folder(id, 'text'), `${fileId}.warnings.json`), []);
  const saveTextWarnings = (id: string, fileId: string, warnings: string[]) => {
    const path = join(folder(id, 'text'), `${fileId}.warnings.json`);
    if (warnings.length) save(path, warnings);
    else rmSync(path, { force: true });
  };

  const outline = (id: string): Outline => json<Outline>(course(id, 'outline.json'), { chapters: [], examFiles: [] });
  const saveOutline = (id: string, value: Outline) => {
    folder(id, '');
    save(course(id, 'outline.json'), value);
  };

  const chapterFile = (id: string, chapterId: string) => join(folder(id, 'chapters'), `${chapterId.replace(/[^\w-]/g, '')}.json`);
  /** Beside each chapter, the files it was written from. */
  const madeFrom = (id: string, chapterId: string) => `${chapterFile(id, chapterId)}.files`;
  const signature = (files: string[]) => [...files].sort().join();
  const hasChapter = (id: string, chapterId: string) => existsSync(chapterFile(id, chapterId));
  const saveChapter = (id: string, ch: Chapter, files: string[]) => {
    save(chapterFile(id, ch.id), ch);
    // Older devices compare the attempted inputs with their plan before regenerating a chapter.
    writeAtomic(madeFrom(id, ch.id), signature(ch.sourceCoverage?.attempted ?? files));
  };
  /** The chapter as it is now, with the ids of the files it received. */
  const written = (id: string, chapterId: string): { chapter: Chapter; files: string[] } | null => {
    const chapter = json<Chapter | null>(chapterFile(id, chapterId), null);
    if (!chapter) return null;
    const from = madeFrom(id, chapterId);
    const files = chapter.sourceCoverage
      ? chapter.sourceCoverage.files.filter((f) => f.status !== 'planned').map((f) => f.id)
      : existsSync(from) ? readFileSync(from, 'utf8').split(',').filter(Boolean) : [];
    return { chapter, files };
  };
  /** Unverified legacy coverage is not shown as complete. */
  const isCurrent = (id: string, plan: OutlineChapter) => {
    const coverage = written(id, plan.id)?.chapter.sourceCoverage;
    return !!coverage && !coverage.warnings.length && coverage.files.every((f) => f.status === 'sent') &&
      signature(coverage.files.map((f) => f.id)) === signature(plan.files);
  };
  /** A known coverage limit must not trigger an endless rewrite or rewrite old chapters on upgrade. */
  const wasAttempted = (id: string, plan: OutlineChapter, documents?: string[]) => {
    const found = written(id, plan.id);
    if (!found) return false;
    const coverage = found.chapter.sourceCoverage;
    const planned = signature(plan.files);
    const previous = signature(coverage?.attempted ?? found.files);
    if (previous !== planned && (!documents || previous !== signature(documents))) return false;
    return coverage ? signature(coverage.files.map((f) => f.id)) === planned : existsSync(madeFrom(id, plan.id));
  };

  function chapterIndex(id: string) {
    const dir = folder(id, 'chapters');
    const byId = new Map<string, Chapter[]>();
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      const read = json<Chapter | Chapter[] | null>(join(dir, name), null);
      if (!read) continue;
      for (const ch of Array.isArray(read) ? read : [read]) {
        const bucket = byId.get(ch.id);
        if (bucket) bucket.push(ch);
        else byId.set(ch.id, [ch]);
      }
    }
    for (const bucket of byId.values()) if (bucket.length > 1) bucket.sort((a, b) => a.num - b.num);
    return byId;
  }

  function courseMeta(e: ExamSetup): CourseMeta {
    const [h, m] = e.time.split(':').map(Number);
    const end = h * 60 + m + e.minutes;
    const clock = `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
    const planned = outline(e.id).chapters.filter((c) => c.include);
    const byId = chapterIndex(e.id);
    // What a course made before the engine holds and it does not write: formula sheet, advice, room
    const extra = json<Partial<Pick<CourseMeta, 'shortTitle' | 'professor' | 'formulaSheetMarkdown' | 'professorAdviceMarkdown'> & { exam: Partial<CourseMeta['exam']> }>>(course(e.id, 'course.json'), {});
    const meta: CourseMeta = {
      id: e.id,
      code: e.code || e.title,
      title: e.title,
      shortTitle: e.title,
      professor: '',
      colorVar: 'var(--accent)',
      softColorVar: 'var(--accent-soft)',
      language: e.language,
      exam: {
        // Without a date, Tiwi's own word for it: an hour without a day would sort after every exam
        dateIso: e.date ? `${e.date}T${e.time}:00` : 'TBA',
        dateLabel: e.date ? new Date(`${e.date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long' }) : 'TBA',
        timeLabel: e.date ? `${e.time} – ${clock}` : 'TBA',
        durationLabel: e.minutes >= 60 ? `${Math.floor(e.minutes / 60)} h${e.minutes % 60 ? ` ${e.minutes % 60}` : ''}` : `${e.minutes} min`,
        format: e.oral ? 'Oral' : 'Written',
        room: '',
        conditions: e.conditions,
        weightSummary: '',
      },
      professorAdviceMarkdown: '',
      plannedChapters: planned.map((c, i) => ({ id: c.id, num: i + 1, title: c.title, sourceLabel: '', description: c.description })),
      // The outline decides which chapters are shown, and in which order
      chapters: planned.flatMap((c, i) => byId.get(c.id)?.map((ch) => ({ ...ch, num: i + 1 })) ?? []),
    };
    const { exam, ...own } = extra;
    return { ...meta, ...own, exam: { ...meta.exam, ...exam } };
  }
  /** Only courses with something to study appear in the planner. */
  const courses = (): CourseMeta[] => settings().exams.map(courseMeta).filter((c) => c.chapters.length);

  return {
    data, settings, saveSettings, sources, sourcePath, addSource, addSourceFile, removeSource, replaceSource, links, saveLinks, map, saveMap, rewrites, saveRewrites,
    text, saveText, textWarnings, saveTextWarnings, outline, saveOutline, saveChapter, hasChapter, isCurrent, wasAttempted, written, courseMeta, courses,
  };
}
export type Library = ReturnType<typeof createLibrary>;
