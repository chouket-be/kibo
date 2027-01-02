import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { importEngineProgress } from '../engine/progress';
import type { TermConfig } from '../term.config';
import { Chapter, CourseId, CourseMeta } from '../types/course';
import { DailySchedule, DayFeedback, DayMode, DayPlan } from '../types/schedule';
import { addActivity } from '../utils/activity';
import { dateOf, nextQuizResult, type ExamAttempt } from '../utils/mastery';
import { shownPlan } from '../utils/planner';
import { computeNextSm2 } from '../utils/sm2';
import { useCourseCatalog } from './courseStore';
import { createClock } from './clock';
import { record } from './journal';
import { loadCard, type Entry } from './learner';
import { backupText, loadProfile, type RestoredProgress } from './profile';
import { reconcileTabs, stampChanges } from './merge';
import {
  DEFAULT_STATE,
  hasBackupProgress,
  withDefaults,
  exerciseKey,
  loadState,
  exportText,
  storedIsNewer,
  copyMissing,
  quizKey,
  saveState,
  sectionKey,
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
import { isProgressKey } from './storageText';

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

function withActivity(prev: StudyPersistedState, chapter: string, points: number, warmup?: boolean) {
  return addActivity(prev.activity, chapter, dateOf(Date.now()), points, warmup);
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
  toggleSectionRead: (courseId: CourseId, chapterId: string, sectionId: string, warmup?: boolean) => void;
  recordAttempt: (courseId: CourseId, chapterId: string, id: string, attempt: Attempt, warmup?: boolean) => void;
  recordQuizAnswer: (courseId: CourseId, chapterId: string, questionId: string, correct: boolean, attempt?: ExamAttempt, warmup?: boolean) => void;
  gradeExercise: (courseId: CourseId, chapterId: string, exerciseId: string, grade: ExerciseGrade | null, warmup?: boolean) => void;
  setReading: (change: Partial<ReadingSettings>) => void;
  saveHighlight: (key: string, highlight: Highlight | null) => void;
  saveChapterNote: (chapterKey: string, text: string) => void;
  freezeDay: (date: string, plan: DayPlan, over?: DayPlan) => void;
  setSessionsDone: (date: string, done: Record<string, boolean>, onlyUnmarked?: boolean) => void;
  pinSession: (day: DailySchedule, slot: number, key: string | null) => void;
  replanDay: (date: string) => void;
  rateCard: (cardKey: string, rating: Sm2Rating, warmup?: boolean) => void;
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
  /** `from` is what was on screen when the restore began. False, and nothing adopted, if the student worked since. */
  adoptRestoredProgress: (restored: RestoredProgress, from: { key: string; updatedAt: number }) => boolean;
  /** Present after a restore, until the student works again or changes the courses. */
  undoProgressImport: (() => Promise<boolean>) | null;
  resetAllProgress: () => void;
  /** The stored progress is from a newer Tiwi: nothing is read, written or synced. */
  saveIsNewer: boolean;
  /** The progress saved online is from a newer Tiwi: it is left there. */
  syncIsNewer: boolean;
  /** No room to copy the older progress aside: new work is not stored. */
  saveBlocked: boolean;
  unsavedProgress: { key: string; label: string; exportJSON: () => string; conflict?: { count: number; resolve: (local: boolean) => void; exportSaved: () => string } }[];
  retrySave: () => void;
}

const StudyContext = createContext<StudyContextValue | null>(null);

type Recovery = {
  state: StudyPersistedState;
  expected: string | null | undefined;
  base: StudyPersistedState;
  conflict?: { text: string; count: number; saved: StudyPersistedState };
  term: TermConfig;
  courses?: CourseMeta[];
};

function currentProgress(text: string): StudyPersistedState | undefined {
  try {
    const raw = JSON.parse(text);
    if (raw?.version === DEFAULT_STATE.version && hasBackupProgress(raw)) return withDefaults(raw);
  } catch {
    // Invalid text is not a merge candidate.
  }
}

function storedText(key: string): string | null | undefined {
  try { return localStorage.getItem(key); } catch { return undefined; }
}

export function StudyProvider({ children }: { children: React.ReactNode }) {
  const { termConfig, isLoaded, isCustom, ownCourses, engine, getChapter, getCourse } = useCourseCatalog();
  const storageKey = termConfig.storageKey;
  const [expected] = useState(() => storedText(storageKey));
  const [state, setRawState] = useState<StudyPersistedState>(() => loadState(storageKey));
  const [activeKey, setActiveKey] = useState(storageKey);
  const baseline = useRef({ key: storageKey, text: expected, state });
  const [recovery, setRecovery] = useState<ReadonlyMap<string, Recovery>>(() => new Map());
  const [saveAttempt, setSaveAttempt] = useState(0);
  const retrySave = useCallback(() => setSaveAttempt(attempt => attempt + 1), []);
  const choice = useRef<{ conflict: NonNullable<Recovery['conflict']>; local: boolean } | null>(null);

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
    if (!isLoaded) return;
    if (baseline.current.key !== storageKey) {
      const unsaved = recovery.get(storageKey);
      const text = unsaved ? unsaved.expected : storedText(storageKey);
      const next = unsaved?.state ?? loadState(storageKey);
      baseline.current = { key: storageKey, text, state: unsaved?.base ?? next };
      setActiveKey(storageKey);
      setRawState(next);
      return;
    }
    if (activeKey !== storageKey) return;

    const { text: expected, state: lastSaved } = baseline.current;
    // A newer save was intentionally left unread; only track new work the tab actually holds.
    if (saveIsNewer && state === lastSaved) return;
    let nextState = state;
    let saved = isProgressKey(storageKey) && saveState(state, storageKey, expected ?? null);
    const decision = choice.current;
    choice.current = null;
    const pending = recovery.get(storageKey);
    let conflict: Recovery['conflict'];
    if (saved === false && !saveIsNewer && isProgressKey(storageKey) && expected !== undefined) {
      const text = storedText(storageKey);
      if (text && text !== expected) {
        const other = currentProgress(text);
        if (other) {
          const selected = decision && decision.conflict === pending?.conflict && decision.conflict.text === text && pending.state === state;
          const merged = reconcileTabs(lastSaved, state, other, selected ? decision.local : false);
          if (merged.conflicts && !selected) {
            conflict = { text, count: merged.conflicts, saved: other };
          } else {
            nextState = merged.state;
            if (selected) {
              const at = Math.max(Date.now(), nextState.updatedAt + 1);
              nextState = stampChanges(other, { ...nextState, updatedAt: at }, at);
            }
            saved = saveState(nextState, storageKey, text);
          }
        }
      }
    }
    if (saved !== false) {
      baseline.current = { key: storageKey, text: saved, state: nextState };
      if (nextState !== state) setRawState(nextState);
      if (recovery.has(storageKey)) {
        const next = new Map(recovery);
        next.delete(storageKey);
        setRecovery(next);
      }
    } else if (pending?.state !== state || pending.conflict?.text !== conflict?.text) {
      setRecovery(new Map(recovery).set(storageKey, { state, expected, base: lastSaved, conflict, term: termConfig, courses: isCustom ? ownCourses : undefined }));
    }
  }, [state, storageKey, activeKey, isLoaded, saveIsNewer, saveAttempt, recovery, termConfig, isCustom, ownCourses]);

  const hasUnsavedProgress = recovery.size > 0;
  useEffect(() => {
    if (!hasUnsavedProgress) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedProgress]);

  const saveBlocked = useMemo(() => copyMissing(storageKey), [storageKey, state]);

  // What was done in the desktop engine joins the progress; the progress from before is copied aside once
  useEffect(() => {
    if (!isLoaded || activeKey !== storageKey || !engine.progress || saveIsNewer) return;
    const ids = engine.courses.map((c) => c.id);
    setRawState((prev) => {
      const next = importEngineProgress(prev, engine.progress, ids);
      const aside = `${storageKey}:before-engine`;
      if (next !== prev && prev.updatedAt && storedText(aside) === null && !saveState(prev, aside, null)) return prev;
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

  const toggleSectionRead = useCallback((courseId: CourseId, chapterId: string, sectionId: string, warmup?: boolean) => {
    const key = sectionKey(courseId, chapterId, sectionId);
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      readSections: {
        ...prev.readSections,
        [key]: !prev.readSections[key],
      },
      activity: prev.readSections[key] ? prev.activity : withActivity(prev, `${courseId}:${chapterId}`, 2, warmup),
    }));
  }, [setState]);

  /** An exercise the assistant marked. */
  const recordAttempt = useCallback((courseId: CourseId, chapterId: string, id: string, attempt: Attempt, warmup?: boolean) => {
    // A contested mark is the same answer marked again
    if (!stateRef.current.attempts[`${courseId}:${chapterId}:${id}`])
      note({ chapter: `${courseId}:${chapterId}`, item: id, kind: 'attempt', score: attempt.score, first: true, mistake: attempt.mistake, help: attempt.help });
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      attempts: { ...prev.attempts, [`${courseId}:${chapterId}:${id}`]: attempt },
      activity: withActivity(prev, `${courseId}:${chapterId}`, 1, warmup),
    }));
  }, [setState, note]);

  const recordQuizAnswer = useCallback(
    (courseId: CourseId, chapterId: string, questionId: string, correct: boolean, attempt?: ExamAttempt, warmup?: boolean) => {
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
          activity: attempt && previous?.lastAnswered === attempt.at ? prev.activity : withActivity(prev, `${courseId}:${chapterId}`, 1, warmup),
        };
      });
    },
    [setState, note]
  );

  const gradeExercise = useCallback(
    (courseId: CourseId, chapterId: string, exerciseId: string, grade: ExerciseGrade | null, warmup?: boolean) => {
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
          activity: grade ? withActivity(prev, `${courseId}:${chapterId}`, 3, warmup) : prev.activity,
        };
      });
    },
    [setState, note, getChapter]
  );

  /** Not a user action: `updatedAt` stays so opening a page never overrides newer cloud progress. */
  const freezeDay = useCallback((date: string, plan: DayPlan, over?: DayPlan) => {
    setState((prev) => (prev.dayPlans[date]?.frozen && prev.dayPlans[date] !== over ? prev : { ...prev, dayPlans: { ...prev.dayPlans, [date]: plan } }));
  }, [setState]);

  const setSessionsDone = useCallback((date: string, done: Record<string, boolean>, onlyUnmarked = false) => {
    setState((prev) => {
      const plan = prev.dayPlans[date];
      const canMark = (s: DayPlan['slots'][number]) => s.key in done && (!onlyUnmarked || s.done === undefined);
      if (!plan?.slots.some(canMark)) return prev;
      const slots = plan.slots.map((s) => canMark(s) ? { ...s, done: done[s.key] } : s);
      return { ...prev, updatedAt: Date.now(), dayPlans: { ...prev.dayPlans, [date]: { ...plan, slots } } };
    });
  }, [setState]);

  const pinSession = useCallback((day: DailySchedule, slot: number, key: string | null) => {
    const { date } = day;
    setState((prev) => {
      const pins = { ...prev.pins[date] };
      const plan = prev.dayPlans[date];
      const shown = plan && shownPlan(plan, day);
      if (plan && shown) {
        const moved = [];
        for (let i = 0; i < shown.length; i++) {
          const before = plan.slots[i], after = shown[i];
          if (!before.pinned || before.slot === after.slot || pins[before.slot] !== before.key) continue;
          delete pins[before.slot];
          if (after.slot >= 0) moved.push(after);
        }
        for (const s of moved) pins[s.slot] = s.key;
      }
      if (key) pins[slot] = key;
      else delete pins[slot];
      const dayPlans = shown
        ? { ...prev.dayPlans, [date]: { frozen: false, slots: shown.filter((s) => s.slot !== slot) } }
        : prev.dayPlans;
      return { ...prev, updatedAt: Date.now(), pins: { ...prev.pins, [date]: pins }, dayPlans };
    });
  }, [setState]);

  const replanDay = useCallback((date: string) => {
    setState((prev) => ({ ...prev, updatedAt: Date.now(), dayPlans: reopened(prev.dayPlans, date) }));
  }, [setState]);

  const rateCard = useCallback((key: string, rating: Sm2Rating, warmup?: boolean) => {
    const [courseId, chapterId, item] = key.split(':');
    note({ chapter: `${courseId}:${chapterId}`, item, kind: 'card', score: { 1: 0, 2: 0.5, 3: 0.8, 4: 1 }[rating], first: !stateRef.current.sm2Cards[key] });
    setState((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      sm2Cards: {
        ...prev.sm2Cards,
        [key]: computeNextSm2(prev.sm2Cards[key], rating),
      },
      activity: withActivity(prev, `${courseId}:${chapterId}`, 1, warmup),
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

  const unsavedProgress = useMemo(() => Array.from(recovery, ([key, { state: pending, term, courses, conflict }]) => ({
    key,
    label: term.sessionTitle,
    exportJSON: () => backupText(pending, loadProfile(), loadCard(), courses ? { term, courses } : undefined),
    conflict: conflict && {
      count: conflict.count,
      exportSaved: () => backupText(conflict.saved, loadProfile(), loadCard(), courses ? { term, courses } : undefined),
      resolve: (local: boolean) => {
        choice.current = { conflict, local };
        retrySave();
      },
    },
  })), [recovery, retrySave]);

  const [beforeImport, setBeforeImport] = useState<{ key: string; at: number; state: StudyPersistedState; undo: RestoredProgress['undo'] } | null>(null);

  const adoptRestoredProgress = useCallback(({ progress, key, text, previous, undo }: RestoredProgress, from: { key: string; updatedAt: number }) => {
    const sameDesk = key === from.key;
    if (sameDesk && stateRef.current.updatedAt !== from.updatedAt) return false;
    setRecovery(prev => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
    setBeforeImport({ key, at: progress.updatedAt, state: sameDesk ? stateRef.current : previous, undo });
    // Otherwise the restored courses bring their own progress when they are shown.
    if (key === baseline.current.key) {
      baseline.current = { key, text, state: progress };
      setRawState(progress);
    }
    return true;
  }, []);

  // Restored as a new change, so that another device does not bring the imported answers back.
  // Not offered after new work, here or on another device, nor once the courses changed: it would be erased.
  const canUndoProgress = beforeImport?.key === storageKey && beforeImport.at === state.updatedAt && beforeImport.undo.isCurrent();
  const undoProgressImport = useCallback(async () => {
    const expected = baseline.current.text;
    const { updatedAt } = stateRef.current;
    if (!beforeImport || updatedAt !== beforeImport.at || baseline.current.key !== beforeImport.key || expected === undefined) return false;
    const now = Math.max(Date.now(), updatedAt + 1);
    const next = stampChanges(stateRef.current, { ...beforeImport.state, updatedAt: now }, now);
    return beforeImport.undo.run(next, expected, (text) => {
      if (baseline.current.key === beforeImport.key) {
        if (stateRef.current.updatedAt !== updatedAt) return false;
        baseline.current = { key: beforeImport.key, text, state: next };
        setRawState(next);
      }
      setBeforeImport(null);
      return true;
    });
  }, [beforeImport]);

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
      adoptRestoredProgress,
      undoProgressImport: canUndoProgress ? undoProgressImport : null,
      resetAllProgress,
      saveIsNewer,
      syncIsNewer,
      saveBlocked,
      unsavedProgress,
      retrySave,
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
      adoptRestoredProgress,
      canUndoProgress,
      undoProgressImport,
      resetAllProgress,
      saveIsNewer,
      syncIsNewer,
      saveBlocked,
      unsavedProgress,
      retrySave,
      hideItem,
      showItems,
      justHidden,
      clearJustHidden,
    ]
  );

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

/** Keep progress from warm-up steps without counting it towards a regular slot. */
export function WarmupActivity({ children }: { children: React.ReactNode }) {
  const store = useStudyStore();
  const value = useMemo<StudyContextValue>(() => ({
    ...store,
    toggleSectionRead: (course, chapter, section) => store.toggleSectionRead(course, chapter, section, true),
    recordAttempt: (course, chapter, id, attempt) => store.recordAttempt(course, chapter, id, attempt, true),
    recordQuizAnswer: (course, chapter, id, correct, attempt) => store.recordQuizAnswer(course, chapter, id, correct, attempt, true),
    gradeExercise: (course, chapter, id, grade) => store.gradeExercise(course, chapter, id, grade, true),
    rateCard: (key, rating) => store.rateCard(key, rating, true),
  }), [store]);
  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudyStore(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudyStore must be used inside StudyProvider');
  return ctx;
}
