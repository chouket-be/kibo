import { mergeStates } from '../store/merge';
import { DEFAULT_STATE, type StudyPersistedState } from '../store/state';

/**
 * Stored per course. Day plans, day modes, pins and day reviews are kept per date: those of the engine would
 * replace the student's own, so they stay where they are.
 */
const PER_COURSE = [
  'readSections', 'quizResults', 'exercisesDone', 'exerciseGrades', 'sm2Cards', 'activity', 'attempts', 'highlights', 'chapterNotes', 'hidden',
] as const;

/**
 * Adds to Kibo what was done in the engine on its courses. One way: the engine is never written. Returns
 * `local` itself when there is nothing new.
 */
export function importEngineProgress(local: StudyPersistedState, engine: StudyPersistedState | null, courseIds: string[]): StudyPersistedState {
  if (!engine) return local;
  const ids = new Set(courseIds);
  const mine = (key: string) => ids.has(key.split(':')[0]);
  const only = (map: Record<string, unknown>, keep: (key: string) => boolean) =>
    Object.fromEntries(Object.entries(map).filter(([key]) => keep(key)));
  const remote = {
    ...DEFAULT_STATE,
    ...Object.fromEntries(PER_COURSE.map((field) => [field, only(engine[field], mine)])),
    stamps: only(engine.stamps, (key) => mine(key.split('|')[1] ?? '')),
    theme: local.theme,
    readingFont: local.readingFont,
    reading: local.reading,
    updatedAt: Math.max(local.updatedAt, engine.updatedAt),
  } as StudyPersistedState;
  const merged = mergeStates(local, remote);
  return merged.localChanged ? merged.state : local;
}
