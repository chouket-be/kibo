import { useCallback, useEffect, useRef } from 'react';
import { useCourseCatalog } from '../store/courseStore';
import { PROFILE_CHANGED } from '../store/profile';
import { useStudyStore } from '../store/useStudyStore';
import { sendFile } from './api';

const WAIT_MS = 5000;

/**
 * Sends the window's full backup to the engine, which copies it to the Drive: the student's own courses
 * and progress are kept by the window only. The sample is not theirs, and is never sent.
 */
export function useSendCopy() {
  const { isLoaded, isCustom, isSample, ownCourses, termConfig, engine, workspaceErrors } = useCourseCatalog();
  const { state, exportProgressJSON } = useStudyStore();
  // An unreadable workspace file shows an empty desk: sending it would take the place of the student's courses
  const ready = engine.present && isLoaded && !workspaceErrors.length && (isCustom || (!isSample && state.updatedAt > 0));
  const send = useCallback(async () => {
    if (ready) await sendFile('/api/backup', new Blob([exportProgressJSON()], { type: 'application/json' }));
  }, [ready, exportProgressJSON]);
  return { send, ready, updatedAt: state.updatedAt, ownCourses, termConfig };
}

/** Sends it a moment after the progress, the courses, the timetable or the rhythm changed. */
export function useWindowCopy(): void {
  const { send, ready, updatedAt, ownCourses, termConfig } = useSendCopy();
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
}
