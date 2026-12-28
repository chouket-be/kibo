import type { CourseId } from './types/course';

export type SchedulePreset = 'blocus' | 'early' | 'semester';

export interface TermPeriodConfig {
  /** Inclusive start date (`YYYY-MM-DD`). */
  start: string;
  /** Inclusive end date (`YYYY-MM-DD`). */
  end: string;
  /** Navigation label for the schedule view. */
  label: string;
}

export interface TermConfig {
  /** Short brand name shown in the sidebar header. */
  appName: string;
  /** Compact term pill next to the brand name. */
  termBadge: string;
  /** Main heading on the Study Hub view. */
  sessionTitle: string;
  /** Lead paragraph under the heading on the Study Hub view. */
  sessionSubtitle: string;
  /**
   * localStorage key for persisted student progress.
   * Set once per term and NEVER change mid-term, or existing progress disappears.
   */
  storageKey: string;
  /** Study period window used by the adaptive planner. */
  period: TermPeriodConfig;
  /** Daily rhythm preset: 'blocus' (10:00–22:00), 'early' (08:00–19:30), or 'semester' (evenings + weekends). */
  schedulePreset?: SchedulePreset;
  /** Optional relative exam importance weights per chapter (default: 1.0). */
  chapterWeights?: Partial<Record<CourseId, Record<string, number>>>;
}

export const TERM_CONFIG: TermConfig = {
  appName: 'Atelier',
  termBadge: 'Term',
  sessionTitle: 'Sample Exam Session',
  sessionSubtitle: 'Replace src/term.config.ts and src/data/ — or import JSON from your AI on the Import tab.',
  storageKey: 'study-atelier:sample:v1',
  period: {
    start: '2027-01-01',
    end: '2027-01-14',
    label: 'Study schedule',
  },
  schedulePreset: 'blocus',
  chapterWeights: {},
};
