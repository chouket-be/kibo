import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useCourseCatalog } from '../store/courseStore';
import { PROFILE_CHANGED, readBackup } from '../store/profile';
import type { StudyPersistedState } from '../store/state';
import { useStudyStore } from '../store/useStudyStore';
import { get, sendFile } from './api';

const WAIT_MS = 5000;

const DONE = ['readSections', 'quizResults', 'exercisesDone', 'exerciseGrades', 'sm2Cards', 'activity', 'attempts', 'highlights', 'chapterNotes'] as const;
/** Something the student did, beyond what the engine already holds. */
const hasWork = (state: StudyPersistedState, engine?: StudyPersistedState | null) =>
  DONE.some((field) => Object.keys(state[field]).some((key) => !(engine && key in engine[field])));

/**
 * Where the window stands with the copy the engine holds: nothing is sent over it before 'settled'.
 * 'checking': the window was found empty and the copy is not read yet. 'offered': the student has neither
 * restored nor refused it.
 */
type Offer = 'checking' | 'offered' | 'settled';
const OFFER = 'tiwi:copy-offer';
const OFFER_CHANGED = 'tiwi:copy-offer-changed';
/** The mark, when storage is too full to take it. */
let unsaved: Offer | null = null;
const offer = (): Offer | null => {
  try { return unsaved ?? (localStorage.getItem(OFFER) as Offer | null); } catch { return 'settled'; }
};
function setOffer(value: Offer) {
  try {
    localStorage.setItem(OFFER, value);
    unsaved = null;
  } catch {
    unsaved = value;
  }
  window.dispatchEvent(new Event(OFFER_CHANGED));
}
/** The student restored a backup or refused the copy. */
export const settleCopyOffer = () => setOffer('settled');
const onOffer = (changed: () => void) => {
  window.addEventListener(OFFER_CHANGED, changed);
  return () => window.removeEventListener(OFFER_CHANGED, changed);
};

/**
 * Sends the window's full backup to the engine, which copies it to the Drive: the student's own courses
 * and progress are kept by the window only. The sample is not theirs, and is never sent.
 */
export function useSendCopy() {
  const { isLoaded, isCustom, isSample, ownCourses, termConfig, engine, workspaceErrors } = useCourseCatalog();
  const { state, progressKey, exportProgressJSON } = useStudyStore();
  const held = useSyncExternalStore(onOffer, offer, () => null);
  // An unreadable workspace file shows an empty desk: sending it would take the place of the student's courses
  const loaded = isLoaded && !workspaceErrors.length;
  // A window that may have lost its storage never takes the place of the copy
  const ready = engine.present && loaded && held === 'settled' && (isCustom || (!isSample && hasWork(state)));
  const send = useCallback(async () => {
    if (ready) await sendFile('/api/backup', new Blob([exportProgressJSON()], { type: 'application/json' }));
  }, [ready, exportProgressJSON]);
  return {
    send, ready, held, engine, isCustom, state, updatedAt: state.updatedAt, ownCourses, termConfig,
    loaded: loaded && progressKey === termConfig.storageKey,
  };
}

/**
 * Sends it a moment after the progress, the courses, the timetable or the rhythm changed.
 * True when the engine holds a copy this window lost, to be offered: never put back by itself.
 */
export function useWindowCopy(): boolean {
  const { send, ready, held, loaded, engine, isCustom, state, updatedAt, ownCourses, termConfig } = useSendCopy();
  // Marked once: a window without any of the student's answers may have lost them
  useEffect(() => {
    if (loaded && held === null) setOffer(hasWork(state, engine.progress) ? 'settled' : 'checking');
  }, [loaded, held, state, engine.progress]);

  const look = loaded && engine.present && held === 'checking';
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!look) return;
    let stale = false;
    let timer = 0;
    void get<{ copy: string | null }>('/api/backup').then(({ copy }) => {
      if (stale) return;
      if (copy === null) return setOffer('settled');
      const read = readBackup(copy);
      // A copy this Tiwi cannot read is the student's to refuse. The courses may have survived in the
      // workspace file, and only the progress be lost
      const lost = !read.ok || hasWork(read.backup.progress, engine.progress) || (!isCustom && !!read.backup.catalog?.courseCount);
      setOffer(lost ? 'offered' : 'settled');
    }).catch(() => {
      if (!stale) timer = window.setTimeout(() => setTries((n) => n + 1), WAIT_MS);
    });
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [look, isCustom, engine.progress, tries]);

  const latest = useRef(send);
  latest.current = send;
  useEffect(() => {
    if (!ready) return;
    let timer = 0;
    const later = () => {
      window.clearTimeout(timer);
      // A failed send is made again at the next change, or by "Back up now"
      timer = window.setTimeout(() => void latest.current().catch(() => {}), WAIT_MS);
    };
    later();
    // The rhythm is saved with the profile, apart from the progress and the courses
    window.addEventListener(PROFILE_CHANGED, later);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(PROFILE_CHANGED, later);
    };
  }, [ready, updatedAt, ownCourses, termConfig]);
  return held === 'offered';
}
