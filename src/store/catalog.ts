import { COURSES as BUILTIN_COURSES } from '../data';
import { TERM_CONFIG as BUILTIN_TERM, type TermConfig } from '../term.config';
import type { CourseMeta } from '../types/course';
import { validateImportJson } from '../utils/importValidation';
import { addDays } from '../utils/scheduleEngine';
import { getTodayDateStr } from '../utils/scheduleEngine';

export interface Catalog {
  term: TermConfig;
  courses: CourseMeta[];
  /** False only for the sample shipped with Tiwi. */
  isCustom: boolean;
}

export interface StoredCatalog {
  term: TermConfig;
  courses: CourseMeta[];
  updatedAt: number;
  /** True when these changes are not in the workspace file; missing in copies saved by older versions. */
  pending?: boolean;
  /** Fingerprint of the workspace file these changes started from; null when there was none. */
  base?: string | null;
}

/**
 * `ok`: nothing to settle. `unwritten`: the browser copy is newer than the unchanged workspace file.
 * `conflict`: both changed, the student chooses.
 */
export type WorkspaceStatus = 'ok' | 'unwritten' | 'conflict';

export interface ActiveCatalog extends Catalog {
  /** Why the workspace file could not be read; empty when it is valid or absent. */
  errors: string[];
  status: WorkspaceStatus;
  /** The browser copy holds changes the workspace file does not have, even when that file cannot be read. */
  pending: boolean;
}

export function withTermDefaults(term: Partial<TermConfig> | undefined): TermConfig {
  return { ...BUILTIN_TERM, ...(term ?? {}), period: term?.period ?? BUILTIN_TERM.period };
}

/** The sample always has its exam two weeks ahead: a term already over teaches nothing. */
export function sampleFor(today: string): Catalog {
  const end = addDays(today, 13);
  const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${end}T12:00:00Z`));
  return {
    term: { ...BUILTIN_TERM, period: { ...BUILTIN_TERM.period, start: today, end } },
    courses: BUILTIN_COURSES.map((course) => ({ ...course, exam: { ...course.exam, dateIso: `${end}T09:00:00`, dateLabel } })),
    isCustom: false,
  };
}

export const SAMPLE: Catalog = sampleFor(getTodayDateStr());

export function serializeCatalog({ term, courses }: Pick<Catalog, 'term' | 'courses'>): string {
  return JSON.stringify({ kind: 'term-bundle', term, courses }, null, 2);
}

/** Tells two versions of the workspace file apart (FNV-1a and length); not for security. */
export function fingerprint(text: string | null): string | null {
  if (text === null) return null;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}-${(h >>> 0).toString(16)}`;
}

export function readWorkspace(text: string): { catalog: Catalog | null; errors: string[] } {
  const checked = validateImportJson(text, { allowEmptyCourses: true });
  if (!checked.ok) return { catalog: null, errors: checked.errors };
  if (checked.bundle.kind !== 'term-bundle') {
    return { catalog: null, errors: ['Expected kind "term-bundle" in workspace-bundle.json.'] };
  }
  return { catalog: { term: withTermDefaults(checked.bundle.term), courses: checked.bundle.courses, isCustom: true }, errors: [] };
}

/**
 * Picks what the student sees at startup. The workspace file is the reference: the browser copy only wins
 * while it holds changes that never reached the file. A workspace without courses is the student's own
 * empty desk, never the sample.
 */
export function chooseCatalog(saved: StoredCatalog | null, bundleText: string | null, canWriteWorkspace = true): ActiveCatalog {
  const mine: Catalog | null = saved && Array.isArray(saved.courses)
    ? { term: withTermDefaults(saved.term), courses: saved.courses, isCustom: true }
    : null;
  // Older versions wrote both copies from the desktop app, and only the browser copy elsewhere.
  const pending = mine !== null && (saved!.pending ?? !canWriteWorkspace);

  if (bundleText === null) return { ...(mine ?? SAMPLE), errors: [], status: pending ? 'unwritten' : 'ok', pending };

  const { catalog, errors } = readWorkspace(bundleText);
  if (!catalog) {
    const empty: Catalog = { term: { ...BUILTIN_TERM, sessionTitle: BUILTIN_TERM.appName }, courses: [], isCustom: true };
    return { ...(mine ?? empty), errors, status: 'ok', pending };
  }
  if (!mine || !pending) return { ...catalog, errors, status: 'ok', pending: false };
  return { ...mine, errors, status: saved!.base === fingerprint(bundleText) ? 'unwritten' : 'conflict', pending };
}

/** Courses and written chapters that `next` no longer has. */
export function lostContent(current: Catalog, next: CourseMeta[]): { courses: CourseMeta[]; chapters: { course: CourseMeta; count: number }[] } {
  if (!current.isCustom) return { courses: [], chapters: [] };
  const byId = new Map(next.map((c) => [c.id, c]));
  return {
    courses: current.courses.filter((c) => !byId.has(c.id)),
    chapters: current.courses.flatMap((course) => {
      const after = byId.get(course.id);
      if (!after) return [];
      const kept = new Map(after.chapters.map((ch) => [ch.id, ch]));
      // What the student typed, replaced by another text, is lost too.
      const count = course.chapters.filter((ch) => {
        const now = kept.get(ch.id);
        return !now || (ch.handWritten && !now.handWritten);
      }).length;
      return count ? [{ course, count }] : [];
    }),
  };
}

/**
 * Applies a term file imported in the app. When it updates the current desk, the progress key stays, or every
 * answer would seem lost, and so does the timetable the file does not mention. Otherwise it is a new term.
 */
export function applyTermImport(current: Catalog, term: Partial<TermConfig> | undefined, courses: CourseMeta[]): Catalog {
  const known = new Set(current.courses.map((c) => c.id));
  const sameDesk = current.isCustom && (known.size === 0 || courses.some((c) => known.has(c.id)));
  return {
    term: sameDesk ? { ...current.term, ...(term ?? {}), storageKey: current.term.storageKey } : withTermDefaults(term),
    courses: sameDesk ? courses.map((c) => keepSelfStudy(c, current.courses.find((x) => x.id === c.id))) : courses,
    isCustom: true,
  };
}

/** A chapter the student added stays in the schedule when a file lists it again without its mark. */
function keepSelfStudy(next: CourseMeta, before: CourseMeta | undefined): CourseMeta {
  const own = new Set(before?.plannedChapters.filter((p) => p.selfStudy).map((p) => p.id));
  if (!own.size) return next;
  return { ...next, plannedChapters: next.plannedChapters.map((p) => (own.has(p.id) ? { ...p, selfStudy: true } : p)) };
}
