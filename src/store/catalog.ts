import { COURSES as BUILTIN_COURSES } from '../data';
import { TERM_CONFIG as BUILTIN_TERM, type TermConfig } from '../term.config';
import type { CourseMeta } from '../types/course';
import { validateImportJson } from '../utils/importValidation';

export interface StoredCatalog {
  term: TermConfig;
  courses: CourseMeta[];
  updatedAt: number;
}

export interface ActiveCatalog {
  term: TermConfig;
  courses: CourseMeta[];
  /** False only for the sample shipped with Kibo. */
  isCustom: boolean;
  /** Why the workspace file could not be read; empty when it is valid or absent. */
  errors: string[];
}

export function withTermDefaults(term: Partial<TermConfig> | undefined): TermConfig {
  return { ...BUILTIN_TERM, ...(term ?? {}), period: term?.period ?? BUILTIN_TERM.period };
}

/**
 * Picks what the student sees at startup from the browser copy and the desktop workspace file.
 * A workspace without courses is valid: it is the student's own empty desk, never the sample.
 */
export function chooseCatalog(saved: StoredCatalog | null, bundleText: string | null): ActiveCatalog {
  const fromSaved = saved && Array.isArray(saved.courses)
    ? { term: withTermDefaults(saved.term), courses: saved.courses, isCustom: true }
    : null;

  if (bundleText !== null) {
    const checked = validateImportJson(bundleText, { allowEmptyCourses: true });
    const errors = !checked.ok
      ? checked.errors
      : checked.bundle.kind !== 'term-bundle'
        ? ['Expected kind "term-bundle" in workspace-bundle.json.']
        : [];
    if (checked.ok && checked.bundle.kind === 'term-bundle') {
      const term = withTermDefaults(checked.bundle.term);
      if (!fromSaved || fromSaved.term.storageKey !== term.storageKey) {
        return { term, courses: checked.bundle.courses, isCustom: true, errors };
      }
    }
    if (!fromSaved && errors.length) {
      return { term: { ...BUILTIN_TERM, sessionTitle: BUILTIN_TERM.appName }, courses: [], isCustom: true, errors };
    }
    if (fromSaved) return { ...fromSaved, errors };
  }

  return fromSaved ? { ...fromSaved, errors: [] } : { term: BUILTIN_TERM, courses: BUILTIN_COURSES, isCustom: false, errors: [] };
}
