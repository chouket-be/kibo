import { isNewer, migrate } from './migrations';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { importEngineProgress } from '../engine/progress';
import { useI18n } from '../i18n';
import { Chapter, CourseId, CourseMeta } from '../types/course';
import { DayFeedback, DayMode, DayPlan } from '../types/schedule';
import { dateOf, nextQuizResult, type ExamAttempt } from '../utils/mastery';
import { computeNextSm2 } from '../utils/sm2';
import { useCourseCatalog } from './courseStore';
import { createClock } from './clock';
import { record } from './journal';
import { loadCard, restoreCard, type Entry } from './learner';
import { backupText, loadProfile, restoreProfile } from './profile';
import { stampChanges } from './merge';
import {
  DEFAULT_STATE,
  exerciseKey,
  loadState,
  exportText,
  storedIsNewer,
  copyMissing,
  quizKey,
  saveState,
  sectionKey,
  withDefaults,
  type Attempt,
  type ExerciseGrade,
  type Highlight,
  type LastVisited,
  type ReadingSettings,
  type Sm2Rating,
  type StudyPersistedState,
  type SyncStatus,
  type ThemeMode,
} from './state';
import {
  collectDueCardKeys,
  collectNewCardKeys,
  computeChapterStats,
  computeCourseStats,
  type ChapterStats,
  type CourseStats,
} from './stats';
import { useCloudSync } from './useCloudSync';

export type {
  Attempt,
  ExerciseGrade,
  ExerciseGradeResult,
  Highlight,
  LastVisited,
  QuizResult,
  ReadingFont,
  ReadingSettings,
  Sm2Rating,
  Sm2State,
  StudyPersistedState,
  SyncStatus,
  ThemeMode,
} from './state';
export { cardKey, exerciseKey, quizKey, sectionKey } from './state';
export type { ChapterStats, CourseStats } from './stats';
export { computeNextSm2, formatIntervalLabel, previewIntervals } from '../utils/sm2';

/** Keeps the finished sessions of a day and lets the planner fill the rest again. */
function reopened(plans: Record<string, DayPlan>, date: string): Record<string, DayPlan> {
  const plan = plans[date];
  return plan ? { ...plans, [date]: { frozen: false, slots: plan.slots.filter((s) => s.done) } } : plans;
}

function withActivity(prev: StudyPersistedState, chapter: string, points: number) {
  const today = dateOf(Date.now());
  const days = prev.activity[chapter] ?? {};
  return { ...prev.activity, [chapter]: { ...days, [today]: (days[today] ?? 0) + points } };
}

export interface StudyContextValue {
  state: StudyPersistedState;
  syncStatus: SyncStatus;
  syncUser: string | null;
  syncNow: () => Promise<void>;
  /** This host has no sync, or refuses it for good. */
  syncOff: boolean;
  setTheme: (theme: ThemeMode) => void;
  cycleTheme: () => void;
  toggleFocusMode: () => void;
  setFocusMode: (value: boolean) => void;
  toggleReadingFont: () => void;
  toggleSectionRead: (courseId: CourseId, chapterId: string, sectionId: string) => void;
  recordAttempt: (courseId: CourseId, chapterId: string, id: string, attempt: Attempt) => void;
  recordQuizAnswer: (courseId: CourseId, chapterId: string, questionId: string, correct: boolean, attempt?: ExamAttempt) => void;
  gradeExercise: (courseId: CourseId, chapterId: string, exerciseId: string, grade: ExerciseGrade | null) => void;
  setReading: (change: Partial<ReadingSettings>) => void;
  saveHighlight: (key: string, highlight: Highlight | null) => void;
  saveChapterNote: (chapterKey: string, text: string) => void;
  freezeDay: (date: string, plan: DayPlan, over?: DayPlan) => void;
  setSessionsDone: (date: string, done: Record<string, boolean>) => void;
  pinSession: (date: string, slot: number, key: string | null) => void;
  replanDay: (date: string) => void;
  rateCard: (cardKey: string, rating: Sm2Rating) => void;
  saveDayFeedback: (date: string, feedback: DayFeedback) => void;
  setDayMode: (date: string, mode: DayMode) => void;
  setLastVisited: (info: Omit<LastVisited, 'timestamp'>) => void;
  hideItem: (key: string) => void;
  showItems: (keys: string[]) => void;
  /** The last item set aside, to offer to take it back. */
  justHidden: string | null;
  clearJustHidden: () => void;
  getChapterStats: (chapter: Chapter) => ChapterStats;
  getCourseStats: (course: CourseMeta) => CourseStats;
  /** Storage key of the progress in `state`: it changes once the progress of a loaded catalog is there. */
  progressKey: string;
  getDueCardKeys: (chapters: Chapter[]) => string[];
  getNewCardKeys: (chapters: Chapter[]) => string[];
  exportProgressJSON: () => string;
  importProgressJSON: (json: string) => { ok: boolean; error?: string };
  /** Present after a progress import, until the student works again. */
  undoProgressImport: (() => void) | null;
  resetAllProgress: () => void;
  /** The stored progress is from a newer Kibo: nothing is read, written or synced. */
  saveIsNewer: boolean;
  /** The progress saved online is from a newer Kibo: it is left there. */
  syncIsNewer: boolean;
  /** No room to copy the older progress aside: new work is not stored. */
  saveBlocked: boolean;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export function StudyProvider({ children }: { children: React.ReactNode }) {
  const { lang, t } = useI18n();
  const { termConfig, isLoaded, isCustom, ownCourses, engine, getChapter, getCourse } = useCourseCatalog();
  const storageKey = termConfig.storageKey;
  const [state, setRawState] = useState<StudyPersistedState>(() => loadState(storageKey));
  const [activeKey, setActiveKey] = useState(storageKey);
  const prevKeyRef = useRef(storageKey);

  /** Every student mutation passes through here so it gets stamped for cross-device merge. */
  const setState = useCallback(
    (change: StudyPersistedState | ((prev: StudyPersistedState) => StudyPersistedState)) => {
      setRawState((prev) => stampChanges(prev, typeof change === 'function' ? change(prev) : change, Date.now()));
    },
    []
  );

  // For what is noted in the journal: the answer as it was before this one, and the time it took
  const stateRef = useRef(state);
  stateRef.current = state;
  const clock = useRef(createClock()).current;
  useEffect(() => {
    const seen = () => clock.see(document.visibilityState === 'visible');
    const moved = () => clock.reset();
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('hashchange', moved);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('hashchange', moved);
    };
  }, [clock]);
  const note = useCallback(
    (entry: Omit<Entry, 'at' | 'seconds'>) => {
      const course = getCourse(entry.chapter.split(':')[0]);
      record({ ...entry, at: Date.now(), seconds: clock.take() }, course && { code: course.code, title: course.shortTitle || course.title });
    },
    [clock, getCourse]
  );

  const saveIsNewer = useMemo(() => storedIsNewer(storageKey), [storageKey, state]);

  // Wait for both catalog load and any storageKey transition so stale state is never synced or saved.
  const { syncStatus, syncUser, syncNow, syncOff, syncIsNewer } = useCloudSync(
    state,
    setRawState,
    storageKey,
    isLoaded && activeKey === storageKey && !saveIsNewer
  );

  useEffect(() => {
    if (prevKeyRef.current !== storageKey) {
      prevKeyRef.current = storageKey;
      setActiveKey(storageKey);
      setRawState(loadState(storageKey));
      return;
    }
    saveState(state, storageKey);
  }, [state, storageKey]);

  const saveBlocked = useMemo(() => copyMissing(storageKey), [storageKey, state]);

  // What was done in the desktop engine joins the progress; the progress from before is copied aside once
  useEffect(() => {
    if (!isLoaded || activeKey !== storageKey || !engine.progress || saveIsNewer) return;
    const ids = engine.courses.map((c) => c.id);
    setRawState((prev) => {
      const next = importEngineProgress(prev, engine.progress, ids);
      const aside = `${storageKey}:before-engine`;
      if (next !== prev && prev.updatedAt && !localStorage.getItem(aside)) saveState(prev, aside);
      return next;
    });
  }, [engine, isLoaded, activeKey, storageKey, saveIsNewer]);

  // Apply theme & reading preferences on <html> (keep @chouket-be/tokens polarity aligned)
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'system') {
      root.removeAttribute('data-theme');
      root.removeAttribute('data-cq-theme');
    } else {
      root.setAttribute('data-theme', state.theme);
      root.setAttribute('data-cq-theme', state.theme === 'dark' ? 'dark' : 'light');
    }
  }, [state.theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font', state.readingFont);
  }, [state.readingFont]);

  useEffect(() => {
    const css = document.documentElement.style;
    // Every size is in rem: the root size scales the whole application
    css.fontSize = `${state.reading.size}%`;
    css.setProperty('--read-leading', { compact: '1.5', normal: '1.68', airy: '1.9' }[state.reading.spacing]);
    css.setProperty('--read-measure', { narrow: '56ch', normal: '68ch', wide: '86ch' }[state.reading.width]);
  }, [state.reading]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => ({ ...prev, theme }));
  }, [setState]);

  const cycleTheme = useCallback(() => {
    setState((prev) => {
      const order: ThemeMode[] = ['light', 'dark', 'system'];
      const next = order[(order.indexOf(prev.theme) + 1) % order.length];
      return { ...prev, theme: next };
    });
  }, [setState]);

  const toggleFocusMode = useCallback(() => {
    setState((prev) => ({ ...prev, focusMode: !prev.focusMode }));
  }, [setState]);

  const setFocusMode = useCallback((value: boolean) => {
    setState((prev) => ({ ...prev, focusMode: value }));
  }, [setState]);

  const toggleReadingFont = useCallback(() => {
    setState((prev) => ({ ...prev, readingFont: prev.readingFont === 'sans' ? 'serif' : 'sans' }));
  }, [setState]);

  const setReading = useCallback((change: Partial<ReadingSettings>) => {
    setState((prev) => ({ ...prev, reading: { ...prev.reading, ...change } }));
  }, [setState]);

  const saveHighlight = useCallback((key: string, highlight: Highlight | null) => {
    setState((prev) => {
      const highlights = { ...prev.highlights };
      if (highlight) highlights[key] = highlight;
      else delete highlights[key];
      return { ...prev, updatedAt: Date.now(), highlights };
    });
  }, [setState]);

  const saveChapterNote = useCallback((chapterKey: string, text: string) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      chapterNotes: { ...prev.chapterNotes, [chapterKey]: { text, at: Date.now() } },
    }));
  }, [setState]);

  const toggleSectionRead = useCallback((courseId: CourseId, chapterId: string, sectionId: string) => {
    const key = sectionKey(courseId, chapterId, sectionId);
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      readSections: {
        ...prev.readSections,
        [key]: !prev.readSections[key],
      },
      activity: prev.readSections[key] ? prev.activity : withActivity(prev, `${courseId}:${chapterId}`, 2),
    }));
  }, [setState]);

  /** An exercise the assistant marked. */
  const recordAttempt = useCallback((courseId: CourseId, chapterId: string, id: string, attempt: Attempt) => {
    // A contested mark is the same answer marked again
    if (!stateRef.current.attempts[`${courseId}:${chapterId}:${id}`])
      note({ chapter: `${courseId}:${chapterId}`, item: id, kind: 'attempt', score: attempt.score, first: true, mistake: attempt.mistake, help: attempt.help });
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      attempts: { ...prev.attempts, [`${courseId}:${chapterId}:${id}`]: attempt },
      activity: withActivity(prev, `${courseId}:${chapterId}`, 1),
    }));
  }, [setState, note]);

  const recordQuizAnswer = useCallback(
    (courseId: CourseId, chapterId: string, questionId: string, correct: boolean, attempt?: ExamAttempt) => {
      const key = quizKey(courseId, chapterId, questionId);
      const now = Date.now();
      if (!attempt)
        note({ chapter: `${courseId}:${chapterId}`, item: questionId, kind: 'quiz', score: correct ? 1 : 0, first: !stateRef.current.quizResults[key] });
      setState((prev) => {
        const previous = prev.quizResults[key];
        const result = nextQuizResult(previous, correct, attempt ?? now);
        if (result === previous) return prev;
        return {
          ...prev,
          updatedAt: now,
          quizResults: { ...prev.quizResults, [key]: result },
          activity: attempt && previous?.lastAnswered === attempt.at ? prev.activity : withActivity(prev, `${courseId}:${chapterId}`, 1),
        };
      });
    },
    [setState, note]
  );

  const gradeExercise = useCallback(
    (courseId: CourseId, chapterId: string, exerciseId: string, grade: ExerciseGrade | null) => {
      const key = exerciseKey(courseId, chapterId, exerciseId);
      if (grade) {
        const difficulty = getChapter(courseId, chapterId)?.exercises.find((x) => x.id === exerciseId)?.difficulty;
        const score = { alone: 1, help: 0.6, failed: 0 }[grade];
        note({ chapter: `${courseId}:${chapterId}`, item: exerciseId, kind: 'exercise', score, difficulty, help: grade === 'help', first: !stateRef.current.exerciseGrades[key] });
      }
      setState((prev) => {
        const exerciseGrades = { ...prev.exerciseGrades };
        if (grade) exerciseGrades[key] = { grade, at: Date.now() };
        else delete exerciseGrades[key];
        return {
          ...prev,
          updatedAt: Date.now(),
          exerciseGrades,
          exercisesDone: { ...prev.exercisesDone, [key]: grade === 'alone' || grade === 'help' },
          activity: grade ? withActivity(prev, `${courseId}:${chapterId}`, 3) : prev.activity,
        };
      });
    },
    [setState, note, getChapter]
  );

  /** Not a user action: `updatedAt` stays so opening a page never overrides newer cloud progress. */
  const freezeDay = useCallback((date: string, plan: DayPlan, over?: DayPlan) => {
    setState((prev) => (prev.dayPlans[date]?.frozen && prev.dayPlans[date] !== over ? prev : { ...prev, dayPlans: { ...prev.dayPlans, [date]: plan } }));
  }, [setState]);

  const setSessionsDone = useCallback((date: string, done: Record<string, boolean>) => {
    setState((prev) => {
      const plan = prev.dayPlans[date];
      if (!plan) return prev;
      const slots = plan.slots.map((s) => (s.key in done ? { ...s, done: done[s.key] } : s));
      return { ...prev, updatedAt: Date.now(), dayPlans: { ...prev.dayPlans, [date]: { ...plan, slots } } };
    });
  }, [setState]);

  const pinSession = useCallback((date: string, slot: number, key: string | null) => {
    setState((prev) => {
      const day = { ...prev.pins[date] };
      if (key) day[slot] = key;
      else delete day[slot];
      const plan = prev.dayPlans[date];
      const dayPlans = plan
        ? { ...prev.dayPlans, [date]: { frozen: false, slots: plan.slots.filter((s) => s.slot !== slot) } }
        : prev.dayPlans;
      return { ...prev, updatedAt: Date.now(), pins: { ...prev.pins, [date]: day }, dayPlans };
    });
  }, [setState]);

  const replanDay = useCallback((date: string) => {
    setState((prev) => ({ ...prev, updatedAt: Date.now(), dayPlans: reopened(prev.dayPlans, date) }));
  }, [setState]);

  const rateCard = useCallback((key: string, rating: Sm2Rating) => {
    const [courseId, chapterId, item] = key.split(':');
    note({ chapter: `${courseId}:${chapterId}`, item, kind: 'card', score: { 1: 0, 2: 0.5, 3: 0.8, 4: 1 }[rating], first: !stateRef.current.sm2Cards[key] });
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      sm2Cards: {
        ...prev.sm2Cards,
        [key]: computeNextSm2(prev.sm2Cards[key], rating),
      },
      activity: withActivity(prev, key.split(':').slice(0, 2).join(':'), 1),
    }));
  }, [setState, note]);

  const saveDayFeedback = useCallback((date: string, feedback: DayFeedback) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      dayFeedbacks: { ...prev.dayFeedbacks, [date]: feedback },
    }));
  }, [setState]);

  const setDayMode = useCallback((date: string, mode: DayMode) => {
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      dayModes: { ...prev.dayModes, [date]: mode },
      dayPlans: reopened(prev.dayPlans, date),
    }));
  }, [setState]);

  const setLastVisited = useCallback((info: Omit<LastVisited, 'timestamp'>) => {
    setState((prev) => {
      if (
        prev.lastVisited &&
        prev.lastVisited.courseId === info.courseId &&
        prev.lastVisited.chapterId === info.chapterId &&
        prev.lastVisited.tab === info.tab &&
        prev.lastVisited.section === info.section
      ) {
        return prev;
      }
      return { ...prev, lastVisited: { ...info, timestamp: Date.now() } };
    });
  }, [setState]);

  const [justHidden, setJustHidden] = useState<string | null>(null);
  const hideItem = useCallback(
    (key: string) => {
      setState((prev) => ({ ...prev, hidden: { ...prev.hidden, [key]: true }, updatedAt: Date.now() }));
      setJustHidden(key);
    },
    [setState]
  );
  const showItems = useCallback(
    (keys: string[]) => {
      setState((prev) => ({ ...prev, hidden: Object.fromEntries(Object.entries(prev.hidden).filter(([key]) => !keys.includes(key))), updatedAt: Date.now() }));
    },
    [setState]
  );
  const clearJustHidden = useCallback(() => setJustHidden(null), []);

  const getChapterStats = useCallback(
    (chapter: Chapter) => computeChapterStats(chapter, state),
    [state.readSections, state.quizResults, state.exercisesDone, state.sm2Cards]
  );

  const getCourseStats = useCallback(
    (course: CourseMeta) => computeCourseStats(course, state),
    [state.readSections, state.quizResults, state.exercisesDone, state.sm2Cards]
  );

  const getDueCardKeys = useCallback(
    (chapters: Chapter[]) => collectDueCardKeys(chapters, state.sm2Cards),
    [state.sm2Cards]
  );

  const getNewCardKeys = useCallback(
    (chapters: Chapter[]) => collectNewCardKeys(chapters, state.sm2Cards),
    [state.sm2Cards]
  );

  const exportProgressJSON = useCallback(
    () => exportText(storageKey, () => backupText(state, loadProfile(), loadCard(), isCustom ? { term: termConfig, courses: ownCourses } : undefined)),
    [storageKey, state, isCustom, termConfig, ownCourses]
  );

  const [beforeImport, setBeforeImport] = useState<{ key: string; at: number; state: StudyPersistedState; undoProfile: () => void } | null>(null);

  const importProgressJSON = useCallback((json: string) => {
    try {
      const parsed = JSON.parse(json) as Partial<StudyPersistedState>;
      if (saveIsNewer || (typeof parsed?.version === 'number' && isNewer(parsed))) {
        return { ok: false, error: t.app.saveNewer };
      }
      if (typeof parsed.version !== 'number' || !Number.isInteger(parsed.version) || parsed.version < 1) {
        return { ok: false, error: lang === 'fr' ? 'Version du format de sauvegarde non prise en charge.' : 'Unsupported backup format version.' };
      }
      const converted = withDefaults(migrate(parsed as unknown as Record<string, unknown>) as Partial<StudyPersistedState>);
      const at = Date.now();
      const profile = restoreProfile(json);
      const card = restoreCard(json);
      setBeforeImport({ key: storageKey, at, state, undoProfile: () => (profile(), card()) });
      setState({ ...converted, updatedAt: at });
      return { ok: true };
    } catch {
      return { ok: false, error: lang === 'fr' ? 'Fichier JSON invalide.' : 'Invalid JSON file.' };
    }
  }, [lang, t, saveIsNewer, setState, state, storageKey]);

  // Restored as a new change, so that another device does not bring the imported answers back.
  // Not offered after new work, here or on another device: it would be erased.
  const canUndoProgress = beforeImport?.key === storageKey && beforeImport.at === state.updatedAt;
  const undoProgressImport = useCallback(() => {
    if (!beforeImport || !canUndoProgress) return;
    setState({ ...beforeImport.state, updatedAt: Date.now() });
    beforeImport.undoProfile();
    setBeforeImport(null);
  }, [beforeImport, canUndoProgress, setState]);

  const resetAllProgress = useCallback(() => {
    setState((prev) => ({
      ...DEFAULT_STATE,
      theme: prev.theme,
      readingFont: prev.readingFont,
      updatedAt: Date.now(),
    }));
  }, [setState]);

  const value = useMemo<StudyContextValue>(
    () => ({
      state,
      progressKey: activeKey,
      syncStatus,
      syncUser,
      syncNow,
      syncOff,
      setTheme,
      cycleTheme,
      toggleFocusMode,
      setFocusMode,
      toggleReadingFont,
      toggleSectionRead,
      recordQuizAnswer,
      recordAttempt,
      gradeExercise,
      setReading,
      saveHighlight,
      saveChapterNote,
      hideItem,
      showItems,
      justHidden,
      clearJustHidden,
      freezeDay,
      setSessionsDone,
      pinSession,
      replanDay,
      rateCard,
      saveDayFeedback,
      setDayMode,
      setLastVisited,
      getChapterStats,
      getCourseStats,
      getDueCardKeys,
      getNewCardKeys,
      exportProgressJSON,
      importProgressJSON,
      undoProgressImport: canUndoProgress ? undoProgressImport : null,
      resetAllProgress,
      saveIsNewer,
      syncIsNewer,
      saveBlocked,
    }),
    [
      state,
      activeKey,
      syncStatus,
      syncUser,
      syncNow,
      syncOff,
      setTheme,
      cycleTheme,
      toggleFocusMode,
      setFocusMode,
      toggleReadingFont,
      toggleSectionRead,
      recordQuizAnswer,
      recordAttempt,
      gradeExercise,
      setReading,
      saveHighlight,
      saveChapterNote,
      freezeDay,
      setSessionsDone,
      pinSession,
      replanDay,
      rateCard,
      saveDayFeedback,
      setDayMode,
      setLastVisited,
      getChapterStats,
      getCourseStats,
      getDueCardKeys,
      getNewCardKeys,
      exportProgressJSON,
      importProgressJSON,
      canUndoProgress,
      undoProgressImport,
      resetAllProgress,
      saveIsNewer,
      syncIsNewer,
      saveBlocked,
      hideItem,
      showItems,
      justHidden,
      clearJustHidden,
    ]
  );

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudyStore(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudyStore must be used inside StudyProvider');
  return ctx;
}
