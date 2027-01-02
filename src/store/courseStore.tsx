import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { loadProfile, PROFILE_CHANGED, withRhythm } from './profile';
import { useEngine, type Engine } from '../engine/client';
import { addEngineCourses, engineTerm } from '../engine/courses';
import { useI18n } from '../i18n';
import type { TermConfig } from '../term.config';
import type { Chapter, CourseId, CourseMeta } from '../types/course';
import { withCalendars } from '../utils/calendarLinks';
import { parseIcsToBusyEvents } from '../utils/icsParser';
import { validateAssistantImport, validateImportJson, type ImportDiagnostics, type ImportOptions } from '../utils/importValidation';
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
import { CatalogChanged, catalogRevision, readCatalog, writeCatalog } from './catalogStorage';
import { isProgressKey } from './storageText';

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
  | { ok: true; message: string; undo?: CatalogUndo }
  /** Nothing was changed: the student must accept to lose this content first. */
  | { ok: false; losses: string[] }
  | ({ ok: false } & ImportDiagnostics);

/** The way back from one change, closed by any later change of the catalog. */
export interface CatalogUndo {
  isCurrent: () => boolean;
  /** `prepare` runs just before the save; it throws to stop it. The result can be undone in turn. */
  run: (prepare?: () => void) => Promise<ImportResult>;
}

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
  restoreCatalog: (raw: string, progressKey: string, acceptedLosses: string[], prepare: () => void) => Promise<ImportResult>;
  importIcsText: (raw: string, commuteMin?: number) => Promise<ImportResult>;
  /** The assistant's answer during the web setup: courses join those already typed. */
  importSetupAnswer: (raw: string) => Promise<ImportResult>;
  /** Present after a change made in the app, until the page closes or the workspace file changes. */
  undoImport: (() => Promise<boolean>) | null;
  showSample: () => Promise<boolean>;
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
  /** Browser copy this page read or wrote last: a newer one from another tab is never replaced. */
  const storedRef = useRef<string | null>(null);
  const store = useCallback(async (data: StoredCatalog | null) => {
    storedRef.current = await writeCatalog(data, storedRef.current);
  }, []);
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const storageError = lang === 'fr'
    ? 'Le catalogue n’a pas pu être enregistré et relu. Garde ton fichier et réessaye après avoir libéré de la place.'
    : 'The catalog could not be saved and read back. Keep your file and try again after freeing storage.';
  const changedError = lang === 'fr'
    ? 'Les cours enregistrés ne sont plus ceux de cette page, sans doute à cause d’un autre onglet. Rien n’a été remplacé\u00a0: recharge la page avant de recommencer.'
    : 'The saved courses are no longer those of this page, probably because of another tab. Nothing was replaced: reload the page before trying again.';
  const saveErrors = useCallback(
    (error: unknown) => ({ ok: false as const, errors: [error instanceof CatalogChanged ? changedError : storageError] }),
    [changedError, storageError]
  );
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
    (id: CourseId) => engine.courses.some((c) => c.id === id) && !(isCustom && ownCourses.some((c) => c.id === id && !c.ofEngine)),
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
    const keep = async (pending: boolean) => {
      await store({ term: next.term, courses: next.courses, updatedAt: Date.now(), pending, base: fingerprint(fileTextRef.current) });
      pendingRef.current = pending;
    };

    // An unreadable file may hold the agent's work: leave it for the agent to repair.
    if (!bridge || activeRef.current.errors.length) {
      await keep(true);
      show({ ...next, errors: activeRef.current.errors, status: 'ok' });
      return true;
    }
    const res = await bridge(text, fileTextRef.current).catch(() => ({ ok: false, reason: undefined }));
    if (!res.ok && res.reason === 'changed') return false;
    const reread = res.ok ? await readWorkspaceText() : undefined;
    if (reread !== undefined && reread !== text) return false;
    if (res.ok) fileTextRef.current = text;
    const verifiedFile = reread === text;
    try {
      await keep(!verifiedFile);
    } catch (error) {
      // The desktop file may be the verified durable copy when both browser stores refused.
      if (!verifiedFile) throw error;
      pendingRef.current = false;
    }
    show({ ...next, errors: [], status: verifiedFile || res.reason === 'no-workspace' ? 'ok' : 'unwritten' });
    return true;
  }, [show, store]);

  // Load the browser copy and, on desktop, the workspace file written by the wizard or the agent.
  useEffect(() => {
    let mounted = true;
    void inTurn(async () => {
      try {
        const [saved, text] = await Promise.all([readCatalog(), readWorkspaceText()]);
        if (!mounted) return;
        storedRef.current = catalogRevision(saved);
        const bridge = Boolean(window.atelierInstaller?.saveCatalogBundle);
        fileTextRef.current = text ?? null;
        const next = chooseCatalog(saved, text ?? null, bridge);
        pendingRef.current = next.pending;
        // Outside the desktop app nothing can write the file: the browser copy is the normal place.
        show(!bridge && next.status === 'unwritten' ? { ...next, status: 'ok' } : next);
        if (bridge && next.status === 'unwritten') await save(next).catch(() => undefined);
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

  const putBack = useCallback(async (previous: Catalog): Promise<boolean> => {
    if (previous.isCustom) return save(previous);
    await store(null);
    pendingRef.current = false;
    show({ ...previous, errors: [], status: 'ok' });
    return true;
  }, [save, show, store]);

  const wayBack = useCallback((from: Catalog, to: Catalog): CatalogUndo => {
    const isCurrent = () => {
      const now = activeRef.current;
      // A workspace file cannot be removed from here: it would bring `from` back at the next start.
      return now.term === from.term && now.courses === from.courses && now.status !== 'conflict' && (to.isCustom || fileTextRef.current === null);
    };
    return {
      isCurrent,
      run: (prepare) => inTurn(async (): Promise<ImportResult> => {
        await rereadWorkspace();
        if (!isCurrent()) return { ok: false, errors: [changedError] };
        prepare?.();
        try {
          if (!(await putBack(to))) {
            await rereadWorkspace();
            return { ok: false, errors: [changedError] };
          }
        } catch (error) {
          return saveErrors(error);
        }
        setPrevious(null);
        return { ok: true, message: '', undo: wayBack(to, from) };
      }),
    };
  }, [changedError, inTurn, putBack, rereadWorkspace, saveErrors, setPrevious]);

  /** Applies a change to the newest catalog, never to a version an agent has replaced meanwhile. */
  const change = useCallback(
    (make: (current: Catalog) => Change, acceptedLosses: string[] | 'all', prepare?: () => void): Promise<ImportResult> =>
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
          if (!isProgressKey(res.next.term.storageKey)) return { ok: false, errors: [storageError] };
          prepare?.();
          try {
            if (await save(res.next)) {
              setPrevious(before);
              return { ok: true, message: res.message, undo: wayBack(res.next, before) };
            }
          } catch (error) {
            return saveErrors(error);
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
    [inTurn, lang, rereadWorkspace, save, saveErrors, setPrevious, storageError, wayBack]
  );

  const importJsonText = useCallback(
    async (raw: string, acceptedLosses: string[] = [], options?: ImportOptions): Promise<ImportResult> => {
      const checked = validateAssistantImport(raw, options);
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

  const restoreCatalog = useCallback(
    async (raw: string, progressKey: string, acceptedLosses: string[], prepare: () => void): Promise<ImportResult> => {
      const { catalog, errors } = readWorkspace(raw);
      if (!catalog) return { ok: false, errors };
      // A backup's progress belongs to its own desk, even when it shares course IDs with the current one.
      const res = await change(() => ({ next: { ...catalog, term: { ...catalog.term, storageKey: progressKey } }, message: '' }), acceptedLosses, prepare);
      // Only undone with the progress restored beside it.
      if (res.ok) setPrevious(null);
      return res;
    },
    [change, setPrevious]
  );

  const importSetupAnswer = useCallback(
    async (raw: string): Promise<ImportResult> => {
      const checked = validateAssistantImport(raw);
      if (!checked.ok) return checked;
      const { bundle } = checked;
      if (bundle.kind === 'chapter-bundle') return importJsonText(raw);
      if (bundle.kind !== 'term-bundle') return { ok: false, issue: 'format', errors: ['Expected kind "term-bundle" with the courses and their chapters.'] };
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
              ? 'Ce calendrier est illisible. Exporte-le de nouveau au format .ics, puis réessaie.'
              : 'This calendar could not be read. Export it again as an .ics file and try again.',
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
        try {
          if (!(await putBack(previous))) {
            await rereadWorkspace();
            return false;
          }
          setPrevious(null);
          return true;
        } catch {
          return false;
        }
      }),
    [inTurn, putBack, rereadWorkspace, setPrevious]
  );

  const settleWorkspace = useCallback(
    (keep: 'mine' | 'file') =>
      inTurn(async () => {
        await rereadWorkspace();
        const mine = activeRef.current;
        const file = fileTextRef.current === null ? null : readWorkspace(fileTextRef.current).catalog;
        try {
          if (keep === 'mine') {
            // Changed again since the student chose: the notice stays, with the newest file.
            if (!(await save(mine))) await rereadWorkspace();
          } else if (file) {
            await store({ ...file, updatedAt: Date.now(), pending: false, base: fingerprint(fileTextRef.current) });
            pendingRef.current = false;
            show({ ...file, errors: [], status: 'ok' });
          }
        } catch {
          // Keep the unresolved notice and both versions.
        }
      }),
    [inTurn, rereadWorkspace, save, show, store]
  );

  const canShowSample = isCustom && fileTextRef.current === null && !window.atelierInstaller?.saveCatalogBundle;
  const showSample = useCallback(
    () =>
      inTurn(async () => {
        const { term, courses: list, isCustom: custom } = activeRef.current;
        try {
          await store(null);
          pendingRef.current = false;
          setPrevious({ term, courses: list, isCustom: custom });
          show({ ...SAMPLE, errors: [], status: 'ok' });
          return true;
        } catch {
          return false;
        }
      }),
    [inTurn, setPrevious, show, store]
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
      restoreCatalog,
      importIcsText,
      importSetupAnswer,
      undoImport: canUndo ? undoImport : null,
      showSample,
      exportCatalogJson,
      editCatalog,
    }),
    [active, courses, ownCourses, isEngineCourse, isSample, engine, allChapters, termConfig, planTerm, calendars, isCustom, isLoaded, settleWorkspace, canShowSample, getCourse, getChapter,
      importJsonText, restoreCatalog, importIcsText, importSetupAnswer, canUndo, undoImport, showSample, exportCatalogJson, editCatalog]
  );

  return <CourseContext.Provider value={value}>{children}</CourseContext.Provider>;
}

export function useCourseCatalog(): CourseCatalogValue {
  const ctx = useContext(CourseContext);
  if (!ctx) throw new Error('useCourseCatalog must be used inside CourseProvider');
  return ctx;
}
