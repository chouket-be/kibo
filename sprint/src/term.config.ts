import type { CourseId } from './types/course';

export interface Slot { start: string; end: string; durationMin: number; label: string; isEvening?: boolean }

export interface TermConfig {
  storageKey: string;
  period: { start: string; end: string; label: string };
  chapterWeights?: Partial<Record<CourseId, Record<string, number>>>;
  slots?: Slot[];
  slotOverrides?: Record<string, Slot[]>;
}

/** Set from the student's answers before the planner is imported. */
export const TERM_CONFIG: TermConfig = {
  storageKey: 'sprint:v1',
  period: { start: '2027-01-01', end: '2027-01-31', label: 'Blocus' },
};

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Sessions of up to two hours with a pause between them, from the first to the last hour of the day. */
export function slotsBetween(start: string, end: string): Slot[] {
  const last = minutes(end);
  const out: Slot[] = [];
  let at = minutes(start);
  while (last - at >= 45 && out.length < 6) {
    const length = Math.min(120, last - at);
    const evening = at >= 19 * 60;
    out.push({ start: clock(at), end: clock(at + length), durationMin: length, label: evening ? 'Rappel du soir' : `Séance ${out.length + 1}`, ...(evening ? { isEvening: true } : {}) });
    at += length + 20;
    // Lunch and dinner stay free
    for (const [from, to] of [[12 * 60 + 30, 13 * 60 + 30], [19 * 60 + 15, 20 * 60]]) if (at + 45 > from && at < to) at = to;
  }
  return out;
}
