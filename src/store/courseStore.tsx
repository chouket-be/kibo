import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { COURSES as BUILTIN_COURSES } from '../data';
import { useI18n } from '../i18n';
import { TERM_CONFIG as BUILTIN_TERM, TermConfig } from '../term.config';
import type { Chapter, CourseId, CourseMeta } from '../types/course';
import { parseIcsToBusyEvents } from '../utils/icsParser';
import { validateImportJson } from '../utils/importValidation';
import { chooseCatalog, withTermDefaults, type StoredCatalog } from './catalog';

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

export interface CourseCatalogValue {
  courses: CourseMeta[];
  allChapters: Chapter[];
  termConfig: TermConfig;
  isCustom: boolean;
  isLoaded: boolean;
  /** Problems found in the desktop workspace file, for the student to pass on to their agent. */
  workspaceErrors: string[];
  getCourse: (id: CourseId) => CourseMeta;
  getChapter: (courseId: CourseId, chapterId: string) => Chapter | undefined;
  importJsonText: (raw: string) => { ok: true; message: string } | { ok: false; errors: string[] };
  importIcsText: (raw: string, commuteMin?: number) => { ok: true; message: string } | { ok: false; errors: string[] };
  resetToBuiltIn: () => void;
  exportCatalogJson: () => string;
}

const CourseContext = createContext<CourseCatalogValue | null>(null);

export function CourseProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  const [termConfig, setTermConfig] = useState<TermConfig>(BUILTIN_TERM);
  const [courses, setCourses] = useState<CourseMeta[]>(BUILTIN_COURSES);
  const [isCustom, setIsCustom] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [workspaceErrors, setWorkspaceErrors] = useState<string[]>([]);
  const workspaceUnreadable = workspaceErrors.length > 0;

  const applyTermBundle = useCallback((termPartial: Partial<TermConfig> | undefined, nextCourses: CourseMeta[], persist: boolean) => {
    const mergedTerm = withTermDefaults(termPartial);
    setTermConfig(mergedTerm);
    setCourses(nextCourses);
    setIsCustom(true);
    if (persist) {
      void writeCatalog({ term: mergedTerm, courses: nextCourses, updatedAt: Date.now() });
      // An unreadable workspace file may hold the agent's work: leave it for the agent to repair.
      if (workspaceUnreadable) return;
      const bundleJson = JSON.stringify({ kind: 'term-bundle', term: mergedTerm, courses: nextCourses }, null, 2);
      void window.atelierInstaller?.saveCatalogBundle?.(bundleJson).catch(() => {
        // Ignore when running outside Electron or if workspace path is not set.
      });
    }
  }, [workspaceUnreadable]);

  // Load the browser copy and, on desktop, the workspace file written by the wizard or the agent.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await readCatalog();
        let bundleText: string | null = null;
        try {
          const res = await fetch('./workspace-bundle.json', { cache: 'no-store' });
          // Static hosts answer unknown paths with index.html.
          if (res.ok && res.headers.get('content-type')?.includes('json')) bundleText = await res.text();
        } catch {
          // No workspace file outside the desktop app.
        }
        if (!active) return;
        const next = chooseCatalog(saved, bundleText);
        setTermConfig(next.term);
        setCourses(next.courses);
        setIsCustom(next.isCustom);
        setWorkspaceErrors(next.errors);
      } finally {
        if (active) setIsLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const importJsonText = useCallback(
    (raw: string): { ok: true; message: string } | { ok: false; errors: string[] } => {
      const checked = validateImportJson(raw);
      if (!checked.ok) return checked;

      if (checked.bundle.kind === 'term-bundle') {
        applyTermBundle(checked.bundle.term, checked.bundle.courses, true);
        return {
          ok: true,
          message:
            lang === 'fr'
              ? `${checked.bundle.courses.length} cours importé(s). La progression est conservée si les identifiants correspondent.`
              : `Imported ${checked.bundle.courses.length} course(s). Progress keys stay intact when IDs match.`,
        };
      }

      if (checked.bundle.kind === 'schedule-bundle') {
        const nextTerm: TermConfig = {
          ...termConfig,
          personalSchedule: checked.bundle.personalSchedule,
        };
        applyTermBundle(nextTerm, courses, true);
        const ps = checked.bundle.personalSchedule;
        return {
          ok: true,
          message:
            lang === 'fr'
              ? `Horaire personnel importé (${ps.busyEvents.length} événement(s) fixe(s), ${ps.commuteMin}\u00a0min de trajet aller).`
              : `Imported personal timetable (${ps.busyEvents.length} fixed event(s), ${ps.commuteMin}m commute each way).`,
        };
      }

      const { courseId, chapter } = checked.bundle;
      const targetIdx = courses.findIndex((c) => c.id === courseId);
      if (targetIdx < 0) {
        return {
          ok: false,
          errors: [
            lang === 'fr'
              ? `Le cours «\u00a0${courseId}\u00a0» n’existe pas encore. Importez d’abord un term-bundle qui le contient.`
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

      applyTermBundle(termConfig, nextCourses, true);
      return {
        ok: true,
        message:
          lang === 'fr'
            ? `Chapitre «\u00a0${chapter.title}\u00a0» mis à jour dans ${courses[targetIdx].code}.`
            : `Updated chapter "${chapter.title}" in ${courses[targetIdx].code}.`,
      };
    },
    [applyTermBundle, courses, lang, termConfig]
  );

  const importIcsText = useCallback(
    (raw: string, commuteMin?: number): { ok: true; message: string } | { ok: false; errors: string[] } => {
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
      const { events, skippedAllDay } = parseIcsToBusyEvents(raw, {
        periodStart: termConfig.period.start,
        periodEnd: termConfig.period.end,
      });
      if (!events.length) {
        return {
          ok: false,
          errors: [
            lang === 'fr'
              ? 'Aucun événement daté trouvé sur la période d’étude configurée (les journées entières sont ignorées).'
              : 'No timed events found inside the configured study period (all-day events are skipped).',
          ],
        };
      }
      const prev = termConfig.personalSchedule;
      const resolvedCommute =
        typeof commuteMin === 'number' && Number.isFinite(commuteMin)
          ? Math.max(0, Math.min(240, Math.round(commuteMin)))
          : prev?.commuteMin ?? 30;
      const nextPersonal = {
        commuteMin: resolvedCommute,
        ...(prev?.commuteByCampus ? { commuteByCampus: prev.commuteByCampus } : {}),
        ...(prev?.campusTransfers ? { campusTransfers: prev.campusTransfers } : {}),
        ...(prev?.transitionMin !== undefined ? { transitionMin: prev.transitionMin } : {}),
        dayStart: prev?.dayStart ?? (termConfig.schedulePreset === 'early' ? '08:00' : '08:30'),
        dayEnd: prev?.dayEnd ?? (termConfig.schedulePreset === 'early' ? '19:30' : '22:00'),
        blockMin: prev?.blockMin ?? 90,
        breakMin: prev?.breakMin ?? 15,
        ...(prev?.maxDailyStudyMin !== undefined ? { maxDailyStudyMin: prev.maxDailyStudyMin } : {}),
        ...(prev?.restWeekdays ? { restWeekdays: prev.restWeekdays } : {}),
        meals: prev?.meals ?? [
          { start: '12:30', end: '13:30', title: lang === 'fr' ? 'Déjeuner' : 'Lunch' },
          { start: '19:00', end: '20:00', title: lang === 'fr' ? 'Dîner' : 'Dinner' },
        ],
        busyEvents: events,
      };
      applyTermBundle({ ...termConfig, personalSchedule: nextPersonal }, courses, true);
      const skippedNote = skippedAllDay
        ? lang === 'fr'
          ? ` (${skippedAllDay} événement(s) journée entière ignoré(s))`
          : ` (${skippedAllDay} all-day event(s) skipped)`
        : '';
      return {
        ok: true,
        message:
          lang === 'fr'
            ? `${events.length} événement(s) importé(s) avec ${resolvedCommute}\u00a0min de trajet${skippedNote}.`
            : `Imported ${events.length} calendar event(s) with ${resolvedCommute}m commute buffer${skippedNote}.`,
      };
    },
    [applyTermBundle, courses, lang, termConfig]
  );

  const resetToBuiltIn = useCallback(() => {
    setTermConfig(BUILTIN_TERM);
    setCourses(BUILTIN_COURSES);
    setIsCustom(false);
    void writeCatalog(null);
  }, []);

  const exportCatalogJson = useCallback(
    () =>
      JSON.stringify(
        {
          kind: 'term-bundle',
          term: termConfig,
          courses,
        },
        null,
        2
      ),
    [courses, termConfig]
  );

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
      allChapters,
      termConfig,
      isCustom,
      isLoaded,
      workspaceErrors,
      getCourse,
      getChapter,
      importJsonText,
      importIcsText,
      resetToBuiltIn,
      exportCatalogJson,
    }),
    [courses, allChapters, termConfig, isCustom, isLoaded, workspaceErrors, getCourse, getChapter, importJsonText, importIcsText, resetToBuiltIn, exportCatalogJson]
  );

  return <CourseContext.Provider value={value}>{children}</CourseContext.Provider>;
}

export function useCourseCatalog(): CourseCatalogValue {
  const ctx = useContext(CourseContext);
  if (!ctx) throw new Error('useCourseCatalog must be used inside CourseProvider');
  return ctx;
}
