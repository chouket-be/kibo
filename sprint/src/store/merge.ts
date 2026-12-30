import type { StudyPersistedState } from './useStudyStore';

/** Fields merged entry by entry between two devices. */
const MAPS = [
  'readSections', 'quizResults', 'exercisesDone', 'exerciseGrades', 'sm2Cards', 'dayFeedbacks', 'dayModes', 'dayPlans', 'pins',
  'highlights', 'chapterNotes', 'attempts',
] as const;
type AnyMap = Record<string, unknown>;

/** Time written inside the entry, when it has one. */
function ownTime(v: unknown): number {
  if (!v || typeof v !== 'object') return 0;
  const t = v as Record<string, unknown>;
  for (const k of ['lastAnswered', 'lastReviewed', 'at', 'savedAt']) if (typeof t[k] === 'number') return t[k] as number;
  return 0;
}
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Notes the time of each change that has no time of its own; a removed entry keeps its time too. */
export function stampChanges(prev: StudyPersistedState, next: StudyPersistedState, now: number): StudyPersistedState {
  if (next === prev || next.updatedAt === prev.updatedAt) return next;
  const stamps = { ...prev.stamps };
  for (const f of MAPS) {
    const a = (prev[f] ?? {}) as AnyMap, b = (next[f] ?? {}) as AnyMap;
    if (a === b) continue;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
      if (a[k] !== b[k] && !(k in b && ownTime(b[k]) >= now - 1000)) stamps[`${f}|${k}`] = now;
  }
  return { ...next, stamps };
}

/**
 * Merges the progress of two devices: for each question, card, section, etc. the latest change wins.
 * `localChanged` / `remoteChanged` say which side misses something.
 */
export function mergeStates(local: StudyPersistedState, remote: StudyPersistedState) {
  // After a fresh start, merging an older copy would bring the old results back
  const mine = local.resetAt ?? 0, theirs = remote.resetAt ?? 0;
  if (theirs > mine) return { state: remote, localChanged: true, remoteChanged: false };
  if (mine > theirs) return { state: local, localChanged: false, remoteChanged: true };
  let localChanged = false, remoteChanged = false;
  const out = { ...local } as StudyPersistedState;
  const recent = remote.updatedAt > local.updatedAt ? remote : local;

  for (const f of MAPS) {
    const a = (local[f] ?? {}) as AnyMap, b = (remote[f] ?? {}) as AnyMap, m: AnyMap = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const id = `${f}|${k}`, inA = k in a, inB = k in b;
      if (inA && inB && same(a[k], b[k])) { m[k] = a[k]; continue; }
      const ta = Math.max(local.stamps[id] ?? 0, ownTime(a[k])), tb = Math.max(remote.stamps[id] ?? 0, ownTime(b[k]));
      const useA = ta !== tb ? ta > tb : inA !== inB ? inA : recent === local;
      if (useA ? inA : inB) m[k] = useA ? a[k] : b[k];
      if (useA) remoteChanged = true;
      else localChanged = true;
    }
    (out as unknown as Record<string, AnyMap>)[f] = m;
  }

  // Points of activity: they only grow
  const activity: StudyPersistedState['activity'] = {};
  for (const k of new Set([...Object.keys(local.activity), ...Object.keys(remote.activity)])) {
    const a = local.activity[k] ?? {}, b = remote.activity[k] ?? {};
    activity[k] = {};
    for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[d] ?? 0, y = b[d] ?? 0;
      activity[k][d] = Math.max(x, y);
      if (x < y) localChanged = true;
      if (y < x) remoteChanged = true;
    }
  }
  out.activity = activity;

  out.stamps = { ...remote.stamps };
  for (const [k, t] of Object.entries(local.stamps)) out.stamps[k] = Math.max(t, out.stamps[k] ?? 0);
  if ((remote.lastVisited?.timestamp ?? 0) > (local.lastVisited?.timestamp ?? 0)) { out.lastVisited = remote.lastVisited; localChanged = true; }
  if (!local.updatedAt && remote.updatedAt) {
    // First visit on this device: take the display settings too
    out.theme = remote.theme; out.readingFont = remote.readingFont; out.reading = remote.reading;
    localChanged = true;
  }
  out.updatedAt = Math.max(local.updatedAt, remote.updatedAt);
  return { state: localChanged ? out : local.updatedAt === out.updatedAt ? local : { ...local, updatedAt: out.updatedAt }, localChanged, remoteChanged };
}
