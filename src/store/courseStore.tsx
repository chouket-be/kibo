import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { loadProfile, PROFILE_CHANGED, withRhythm } from './profile';
import { useEngine, type Engine } from '../engine/client';
import { addEngineCourses, engineTerm } from '../engine/courses';
import { useI18n } from '../i18n';
import type { TermConfig } from '../term.config';
import type { Chapter, CourseId, CourseMeta } from '../types/course';
import { withCalendars } from '../utils/calendarLinks';
import { parseIcsToBusyEvents } from '../utils/icsParser';
import { validateImportJson, type ImportOptions } from '../utils/importValidation';
import { personalScheduleFor } from '../utils/personalSchedule';
import {
  applyTermImport,
  chooseCatalog,
  fingerprint,
  lostContent,
  readWorkspace,
  SAMPLE,
  serializeCatalog,
  type Catalog,
  type StoredCatalog,
  type WorkspaceStatus,
} from './catalog';
import { applySetupAnswer } from './catalogEdit';
import { useCalendarLinks, type CalendarLinksValue } from './useCalendarLinks';

const DB_NAME = 'study-atelier-catalog';
const STORE_NAME = 'catalog';
const RECORD_KEY = 'active';
const LS_FALLBACK_KEY = 'study-atelier-catalog:v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Do not use the normal upsert or its quota-tolerant fallback for a cross-origin copy.
export async function insertTransfer(catalog: Catalog | null, stage: () => (() => void) | null): Promise<boolean> {
  const db = await openDb();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let rollback: (() => void) | null = null;
      let conflict = false;
      const stageLast = () => {
        try {
          rollback = stage();
          if (!rollback) {
            conflict = true;
            tx.abort();
          }
        } catch {
          tx.abort();
        }
      };
      tx.onabort = () => {
        if (conflict) return resolve(false);
        try { rollback?.(); } finally { reject(tx.error ?? new Error('Transfer aborted')); }
      };
      tx.oncomplete = () => resolve(Boolean(rollback));
      const existing = store.count(RECORD_KEY);
      existing.onsuccess = () => {
        if (existing.result) return;
        try {
          if (!catalog) return stageLast();
          const record: StoredCatalog = { term: catalog.term, courses: catalog.courses, updatedAt: Date.now() };
          store.add(record, RECORD_KEY);
          const check = store.get(RECORD_KEY);
          check.onsuccess = () => {
            if (JSON.stringify(check.result) !== JSON.stringify(record)) tx.abort();
            else stageLast();
          };
        } catch {
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

async function readCatalog(): Promise<StoredCatalog | null> {
  try {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
        let result: StoredCatalog | null = null;
        req.onsuccess = () => {
          result = (req.result as StoredCatalog | undefined) ?? null;
        };
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error ?? req.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    } finally {
      db.close();
    }
  } catch {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      return raw ? (JSON.parse(raw) as StoredCatalog) : null;
    } catch {
      return null;
    }
  }
}

async function writeCatalog(data: StoredCatalog | null): Promise<void> {
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = data ? store.put(data, RECORD_KEY) : store.delete(RECORD_KEY);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? req.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    } finally {
      db.close();
    }
  } catch {
    try {
      if (data) localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(data));
      else localStorage.removeItem(LS_FALLBACK_KEY);
    } catch {
      // ignore quota errors
    }
  }
}

/** What the app shows, with the state of the workspace file. */
type Shown = Catalog & { errors: string[]; status: WorkspaceStatus };

/**
 * The workspace file served by the desktop app (or by `npm run dev` inside a workspace): null when there is
 * none, undefined when it could not be asked for.
 */
async function readWorkspaceText(): Promise<string | null | undefined> {
  try {
    const res = await fetch('./workspace-bundle.json', { cache: 'no-store' });
    // Static hosts answer unknown paths with index.html.
    return res.ok && res.headers.get('content-type')?.includes('json') ? await res.text() : null;
  } catch {
    return undefined;
  }
}

export type ImportResult =
  | { ok: true; message: string }
  /** Nothing was changed: the student must accept to lose this content first. */
  | { ok: false; losses: string[] }
  | { ok: false; errors: string[] };

type Change = { next: Catalog; message: string } | { errors: string[] };

export interface CourseCatalogValue {
  /** The student's courses, then those of the desktop engine. */
  courses: CourseMeta[];
  /** Without those of the engine: what is saved, exported and edited. */
  ownCourses: CourseMeta[];
  isEngineCourse: (id: CourseId) => boolean;
  /** The sample course is on screen. */
  isSample: boolean;
  engine: Engine;
  allChapters: Chapter[];
  termConfig: TermConfig;
  /** `termConfig` with the events of the followed calendars: to plan and show, never to save or export. */
  planTerm: TermConfig;
  calendars: CalendarLinksValue;
  isCustom: boolean;
  isLoaded: boolean;
  /** Problems found in the desktop workspace file, for the student to pass on to their agent. */
  workspaceErrors: string[];
  workspaceStatus: WorkspaceStatus;
  /** Settles a conflict, or tries again to write changes that never reached the workspace file. */
  settleWorkspace: (keep: 'mine' | 'file') => Promise<void>;
  /** On desktop the workspace is the student's own: there is no sample to go back to. */
  canShowSample: boolean;
  getCourse: (id: CourseId) => CourseMeta;
  getChapter: (courseId: CourseId, chapterId: string) => Chapter | undefined;
  /** `acceptedLosses` is the list the student agreed to; a different one is asked again. */
  importJsonText: (raw: string, acceptedLosses?: string[], options?: ImportOptions) => Promise<ImportResult>;
  importIcsText: (raw: string, commuteMin?: number) => Promise<ImportResult>;
  /** The assistant's answer during the web setup: courses join those already typed. */
  importSetupAnswer: (raw: string) => Promise<ImportResult>;
  /** Present after a change made in the app, until the page closes or the workspace file changes. */
  undoImport: (() => Promise<boolean>) | null;
  showSample: () => Promise<void>;
  exportCatalogJson: () => string;
  /** Applies a change made in a form; `make` returns null when its course no longer exists. */
  editCatalog: (make: (current: Catalog) => Catalog | null) => Promise<{ ok: true } | { ok: false; errors: string[] }>;
}

export const CourseContext = createContext<CourseCatalogValue | null>(null);

export function CourseProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  const [active, setActive] = useState<Shown>({ ...SAMPLE, errors: [], status: 'ok' });
  const [isLoaded, setIsLoaded] = useState(false);
  const previousRef = useRef<Catalog | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const setPrevious = useCallback((catalog: Catalog | null) => {
    previousRef.current = catalog;
    setCanUndo(catalog !== null);
  }, []);
  const activeRef = useRef(active);
  /** Workspace file as last read or written by the app; null when there is none. */
  const fileTextRef = useRef<string | null>(null);
  /** True while the browser copy holds changes the workspace file does not have. */
  const pendingRef = useRef(false);
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const { term: ownTerm, courses: ownCourses, isCustom } = active;
  const engine = useEngine();
  const courses = useMemo(() => addEngineCourses(ownCourses, engine.courses, isCustom), [ownCourses, engine.courses, isCustom]);
  const termConfig = useMemo(() => engineTerm(ownTerm, engine.courses, engine.periodStart, isCustom), [ownTerm, engine, isCustom]);
  const calendars = useCalendarLinks(termConfig.period, isLoaded);
  const [rhythm, setRhythm] = useState(loadProfile);
  useEffect(() => {
    const read = () => setRhythm(loadProfile());
    window.addEventListener(PROFILE_CHANGED, read);
    return () => window.removeEventListener(PROFILE_CHANGED, read);
  }, []);
  const planTerm = useMemo(() => withRhythm(withCalendars(termConfig, calendars.links, lang), rhythm, lang), [termConfig, calendars.links, rhythm, lang]);
  const isSample = !isCustom && !engine.courses.length;
  const isEngineCourse = useCallback(
    (id: CourseId) => engine.courses.some((c) => c.id === id) && !(isCustom && ownCourses.some((c) => c.id === id)),
    [engine.courses, ownCourses, isCustom]
  );

  const show = useCallback((next: Shown) => {
    activeRef.current = next;
    setActive(next);
  }, []);

  /** Imports, undo and re-reads run one after the other: each starts from the result of the last. */
  const inTurn = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(task, task);
    queueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  /** Takes over what an agent wrote in the workspace file since the app last read it. */
  const rereadWorkspace = useCallback(async () => {
    if (fileTextRef.current === null && !window.atelierInstaller?.saveCatalogBundle) return;
    const text = await readWorkspaceText();
    if (text === undefined || text === fileTextRef.current) return;
    fileTextRef.current = text;
    // The file was removed: keep what is shown, the next change writes it again.
    if (text === null) {
      show({ ...activeRef.current, errors: [] });
      return;
    }
    setPrevious(null);
    const now = activeRef.current;
    const { catalog, errors } = readWorkspace(text);
    if (!catalog) show({ ...now, errors });
    else if (pendingRef.current) show({ ...now, errors: [], status: 'conflict' });
    else show({ ...catalog, errors: [], status: 'ok' });
  }, [setPrevious, show]);

  /** Saves in the browser, then in the workspace file when there is one. Returns false if an agent just changed it. */
  const save = useCallback(async (next: Catalog): Promise<boolean> => {
    const text = serializeCatalog(next);
    const bridge = window.atelierInstaller?.saveCatalogBundle;
    const keep = (pending: boolean) => {
      pendingRef.current = pending;
      return writeCatalog({ term: next.term, courses: next.courses, updatedAt: Date.now(), pending, base: fingerprint(fileTextRef.current) });
    };

    // An unreadable file may hold the agent's work: leave it for the agent to repair.
    if (!bridge || activeRef.current.errors.length) {
      await keep(true);
      show({ ...next, errors: activeRef.current.errors, status: 'ok' });
      return true;
    }
    const res = await bridge(text, fileTextRef.current).catch(() => ({ ok: false, reason: undefined }));
    if (!res.ok && res.reason === 'changed') return false;
    if (res.ok) fileTextRef.current = text;
    await keep(!res.ok);
    show({ ...next, errors: [], status: res.ok || res.reason === 'no-workspace' ? 'ok' : 'unwritten' });
    return true;
  }, [show]);

  // Load the browser copy and, on desktop, the workspace file written by the wizard or the agent.
  useEffect(() => {
    let mounted = true;
    void inTurn(async () => {
      try {
        const [saved, text] = await Promise.all([readCatalog(), readWorkspaceText()]);
        if (!mounted) return;
        const bridge = Boolean(window.atelierInstaller?.saveCatalogBundle);
        fileTextRef.current = text ?? null;
        const next = chooseCatalog(saved, text ?? null, bridge);
        pendingRef.current = next.pending;
        // Outside the desktop app nothing can write the file: the browser copy is the normal place.
        show(!bridge && next.status === 'unwritten' ? { ...next, status: 'ok' } : next);
        if (bridge && next.status === 'unwritten') await save(next);
      } finally {
        if (mounted) setIsLoaded(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [inTurn, save, show]);

  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') void inTurn(rereadWorkspace);
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [inTurn, rereadWorkspace]);

  /** Applies a change to the newest catalog, never to a version an agent has replaced meanwhile. */
  const change = useCallback(
    (make: (current: Catalog) => Change, acceptedLosses: string[] | 'all'): Promise<ImportResult> =>
      inTurn(async () => {
        await rereadWorkspace();
        for (let i = 0; i < 3; i++) {
          // Checked at each turn: reading the file again can reveal a second version.
          if (activeRef.current.status === 'conflict') {
            return {
              ok: false,
              errors: [
                lang === 'fr'
                  ? 'Choisis d’abord la version à garder, en haut de la page.'
                  : 'First choose which version to keep, at the top of the page.',
              ],
            };
          }
          const { term, courses: list, isCustom: custom } = activeRef.current;
          const before: Catalog = { term, courses: list, isCustom: custom };
          const res = make(before);
          if ('errors' in res) return { ok: false, errors: res.errors };
          const lost = lostContent(before, res.next.courses);
          const losses = [
            ...lost.courses.map((c) => `${c.code} — ${c.title}`),
            ...lost.chapters.map(({ course, count }) =>
              lang === 'fr' ? `${course.code}\u00a0: ${count} chapitre(s) rédigé(s)` : `${course.code}: ${count} written chapter(s)`
            ),
          ];
          if (acceptedLosses !== 'all' && losses.some((loss) => !acceptedLosses.includes(loss))) return { ok: false, losses };
          if (await save(res.next)) {
            setPrevious(before);
            return { ok: true, message: res.message };
          }
          await rereadWorkspace();
        }
        return {
          ok: false,
          errors: [
            lang === 'fr'
              ? 'Ton assistant modifie l’espace en ce moment. Réessaye quand il a terminé.'
              : 'Your assistant is changing the workspace right now. Try again when it is done.',
          ],
        };
      }),
    [inTurn, lang, rereadWorkspace, save, setPrevious]
  );

  const importJsonText = useCallback(
    async (raw: string, acceptedLosses: string[] = [], options?: ImportOptions): Promise<ImportResult> => {
      const checked = validateImportJson(raw, options);
      if (!checked.ok) return checked;
      const { bundle } = checked;
      return change((current): Change => {
        const { term: termConfig, courses } = current;

        if (bundle.kind === 'term-bundle') {
          return {
            next: applyTermImport(current, bundle.term, bundle.courses),
            message:
              lang === 'fr'
                ? `${bundle.courses.length} cours importé(s). La progression est conservée si les identifiants correspondent.`
                : `Imported ${bundle.courses.length} course(s). Progress keys stay intact when IDs match.`,
          };
        }

        if (bundle.kind === 'schedule-bundle') {
          const ps = bundle.personalSchedule;
          return {
            next: { ...current, term: { ...termConfig, personalSchedule: ps }, isCustom: true },
            message:
              lang === 'fr'
                ? `Horaire personnel importé (${ps.busyEvents.length} événement(s) fixe(s), ${ps.commuteMin}\u00a0min de trajet aller).`
                : `Imported personal timetable (${ps.busyEvents.length} fixed event(s), ${ps.commuteMin}m commute each way).`,
          };
        }

        const { courseId, chapter } = bundle;
        const targetIdx = courses.findIndex((c) => c.id === courseId);
        if (targetIdx < 0) {
          return {
            errors: [
              lang === 'fr'
                ? `Le cours «\u00a0${courseId}\u00a0» n’existe pas encore. Importe d’abord un term-bundle qui le contient.`
                : `Course "${courseId}" does not exist yet. Import a term-bundle containing it first.`,
            ],
          };
        }

        const nextCourses = courses.map((c, idx) => {
          if (idx !== targetIdx) return c;
          const hasPlanned = c.plannedChapters.some((p) => p.id === chapter.id);
          const plannedChapters = hasPlanned
            ? c.plannedChapters
            : [
                ...c.plannedChapters,
                {
                  id: chapter.id,
                  num: chapter.num,
                  title: chapter.title,
                  sourceLabel: chapter.sources[0] ?? (lang === 'fr' ? 'Importé' : 'Imported'),
                  description: chapter.summary,
                },
              ].sort((a, b) => a.num - b.num);
          const existingIdx = c.chapters.findIndex((ch) => ch.id === chapter.id);
          const chapters =
            existingIdx >= 0
              ? c.chapters.map((ch, i) => (i === existingIdx ? chapter : ch))
              : [...c.chapters, chapter].sort((a, b) => a.num - b.num);
          return { ...c, plannedChapters, chapters };
        });

        return {
          next: { ...current, courses: nextCourses, isCustom: true },
          message:
            lang === 'fr'
              ? `Chapitre «\u00a0${chapter.title}\u00a0» mis à jour dans ${courses[targetIdx].code}.`
              : `Updated chapter "${chapter.title}" in ${courses[targetIdx].code}.`,
        };
      }, acceptedLosses);
    },
    [change, lang]
  );

  const importSetupAnswer = useCallback(
    async (raw: string): Promise<ImportResult> => {
      const checked = validateImportJson(raw);
      if (!checked.ok) return checked;
      const { bundle } = checked;
      if (bundle.kind === 'chapter-bundle') return importJsonText(raw);
      if (bundle.kind !== 'term-bundle') return { ok: false, errors: ['Expected kind "term-bundle" with the courses and their chapters.'] };
      return change((current) => ({ next: applySetupAnswer(current, bundle.courses), message: '' }), []);
    },
    [change, importJsonText]
  );

  const importIcsText = useCallback(
    async (raw: string, commuteMin?: number): Promise<ImportResult> => {
      if (!/BEGIN:VCALENDAR/i.test(raw)) {
        return {
          ok: false,
          errors: [
            lang === 'fr'
              ? 'Fichier calendrier .ics invalide (BEGIN:VCALENDAR manquant).'
              : 'Not a valid .ics calendar file (missing BEGIN:VCALENDAR).',
          ],
        };
      }
      return change((current): Change => {
        const { term: termConfig } = current;
        const { events, skippedAllDay } = parseIcsToBusyEvents(raw, {
          periodStart: termConfig.period.start,
          periodEnd: termConfig.period.end,
        });
        if (!events.length) {
          return {
            errors: [
              lang === 'fr'
                ? 'Aucun événement daté trouvé sur la période d’étude configurée (les journées entières sont ignorées).'
                : 'No timed events found inside the configured study period (all-day events are skipped).',
            ],
          };
        }
        const nextPersonal = personalScheduleFor(termConfig, lang, events, commuteMin);
        const resolvedCommute = nextPersonal.commuteMin;
        const skippedNote = skippedAllDay
          ? lang === 'fr'
            ? ` (${skippedAllDay} événement(s) journée entière ignoré(s))`
            : ` (${skippedAllDay} all-day event(s) skipped)`
          : '';
        return {
          next: { ...current, term: { ...termConfig, personalSchedule: nextPersonal }, isCustom: true },
          message:
            lang === 'fr'
              ? `${events.length} événement(s) importé(s) avec ${resolvedCommute}\u00a0min de trajet${skippedNote}.`
              : `Imported ${events.length} calendar event(s) with ${resolvedCommute}m commute buffer${skippedNote}.`,
        };
      }, []);
    },
    [change, lang]
  );

  const editCatalog = useCallback(
    async (make: (current: Catalog) => Catalog | null): Promise<{ ok: true } | { ok: false; errors: string[] }> => {
      const res = await change((current): Change => {
        const next = make(current);
        if (!next) return { errors: [lang === 'fr' ? 'Ce cours n’existe plus.' : 'This course no longer exists.'] };
        // Never save what the app could not read back.
        const checked = validateImportJson(serializeCatalog(next), { allowEmptyCourses: true });
        return checked.ok ? { next, message: '' } : { errors: checked.errors };
      }, 'all');
      return res.ok ? { ok: true } : { ok: false, errors: 'errors' in res ? res.errors : res.losses };
    },
    [change, lang]
  );

  const undoImport = useCallback(
    () =>
      inTurn(async () => {
        await rereadWorkspace();
        const previous = previousRef.current;
        // The agent wrote the file since the import: going back would erase that work.
        if (!previous) return false;
        setPrevious(null);
        if (previous.isCustom) {
          if (await save(previous)) return true;
          await rereadWorkspace();
          return false;
        } else {
          pendingRef.current = false;
          await writeCatalog(null);
          show({ ...previous, errors: [], status: 'ok' });
          return true;
        }
      }),
    [inTurn, rereadWorkspace, save, setPrevious, show]
  );

  const settleWorkspace = useCallback(
    (keep: 'mine' | 'file') =>
      inTurn(async () => {
        await rereadWorkspace();
        const mine = activeRef.current;
        const file = fileTextRef.current === null ? null : readWorkspace(fileTextRef.current).catalog;
        if (keep === 'mine') {
          // Changed again since the student chose: the notice stays, with the newest file.
          if (!(await save(mine))) await rereadWorkspace();
        } else if (file) {
          pendingRef.current = false;
          await writeCatalog({ ...file, updatedAt: Date.now(), pending: false, base: fingerprint(fileTextRef.current) });
          show({ ...file, errors: [], status: 'ok' });
        }
      }),
    [inTurn, rereadWorkspace, save, show]
  );

  const canShowSample = isCustom && fileTextRef.current === null && !window.atelierInstaller?.saveCatalogBundle;
  const showSample = useCallback(
    () =>
      inTurn(async () => {
        const { term, courses: list, isCustom: custom } = activeRef.current;
        await writeCatalog(null);
        setPrevious({ term, courses: list, isCustom: custom });
        show({ ...SAMPLE, errors: [], status: 'ok' });
      }),
    [inTurn, setPrevious, show]
  );

  const exportCatalogJson = useCallback(() => serializeCatalog({ term: ownTerm, courses: ownCourses }), [ownCourses, ownTerm]);

  const allChapters = useMemo(() => courses.flatMap((c) => c.chapters), [courses]);

  const getCourse = useCallback(
    (id: CourseId): CourseMeta => courses.find((c) => c.id === id) ?? courses[0],
    [courses]
  );

  const getChapter = useCallback(
    (courseId: CourseId, chapterId: string): Chapter | undefined =>
      getCourse(courseId)?.chapters.find((ch) => ch.id === chapterId),
    [getCourse]
  );

  const value = useMemo<CourseCatalogValue>(
    () => ({
      courses,
      ownCourses,
      isEngineCourse,
      isSample,
      engine,
      allChapters,
      termConfig,
      planTerm,
      calendars,
      isCustom,
      isLoaded,
      workspaceErrors: active.errors,
      workspaceStatus: active.status,
      settleWorkspace,
      canShowSample,
      getCourse,
      getChapter,
      importJsonText,
      importIcsText,
      importSetupAnswer,
      undoImport: canUndo ? undoImport : null,
      showSample,
      exportCatalogJson,
      editCatalog,
    }),
    [active, courses, ownCourses, isEngineCourse, isSample, engine, allChapters, termConfig, planTerm, calendars, isCustom, isLoaded, settleWorkspace, canShowSample, getCourse, getChapter,
      importJsonText, importIcsText, importSetupAnswer, canUndo, undoImport, showSample, exportCatalogJson, editCatalog]
  );

  return <CourseContext.Provider value={value}>{children}</CourseContext.Provider>;
}

export function useCourseCatalog(): CourseCatalogValue {
  const ctx = useContext(CourseContext);
  if (!ctx) throw new Error('useCourseCatalog must be used inside CourseProvider');
  return ctx;
}
