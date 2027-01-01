import type { StudyPersistedState } from '../store/state';

export const warmupActivityKey = (chapter: string) => `${chapter}:exam-warmup`;

export function addActivity(activity: StudyPersistedState['activity'], chapter: string, date: string, points: number, warmup = false) {
  const key = warmup ? warmupActivityKey(chapter) : chapter;
  const days = activity[key] ?? {};
  return { ...activity, [key]: { ...days, [date]: (days[date] ?? 0) + points } };
}
