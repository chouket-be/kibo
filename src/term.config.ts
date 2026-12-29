import type { CourseId } from './types/course';

export type SchedulePreset = 'blocus' | 'early' | 'semester';

export interface BusyEvent {
  /** ISO weekday (1 = Mon .. 7 = Sun) or exact date (`YYYY-MM-DD`). */
  day: number | string;
  /** Start time (`HH:MM`). */
  start: string;
  /** End time (`HH:MM`). */
  end: string;
  /** Short label (e.g. "ALGO301 Lecture", "Football practice"). */
  title: string;
  /** Campus events automatically get commute/transfer buffers when configured. */
  location?: 'campus' | 'home' | 'other';
  /** Optional campus name (e.g. "ULB Solbosch", "ULB Erasme", "UCL LLN"). */
  campus?: string;
}

/** Part of the day the student works best in: before 12:00, before 18:00, or after. */
export type BestMoment = 'morning' | 'afternoon' | 'evening';

export interface PersonalScheduleConfig {
  /** Default one-way commute time to/from campus in minutes (fallback if `campus` isn't listed in `commuteByCampus`). */
  commuteMin: number;
  /** Optional per-campus one-way commute time in minutes (e.g. `{ "ULB Solbosch": 25, "UCL LLN": 50 }`). */
  commuteByCampus?: Record<string, number>;
  /** Optional inter-campus transfer durations in minutes keyed `"CampusA->CampusB"` (matched symmetrically). */
  campusTransfers?: Record<string, number>;
  /** Breathing buffer in minutes left before/after fixed events before starting study blocks (default 10). */
  transitionMin?: number;
  /** Earliest study window start (`HH:MM`). */
  dayStart: string;
  /** Latest study window end (`HH:MM`). */
  dayEnd: string;
  /** Protected meal breaks skipped only if they overlap a class/commute. */
  meals?: { start: string; end: string; title: string }[];
  /** Preferred study block length in minutes (default 90). */
  blockMin?: number;
  /** Short pause between carved study blocks in minutes (default 15). */
  breakMin?: number;
  /** Optional cap on total study minutes per day. */
  maxDailyStudyMin?: number;
  /** Part of the day filled first when the daily cap leaves a choice. */
  bestMoment?: BestMoment;
  /** ISO weekdays (1..7) defaulted to rest unless overridden. */
  restWeekdays?: number[];
  /** Fixed classes, labs, work shifts, sports, or appointments. */
  busyEvents: BusyEvent[];
}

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
  /** Optional scanned personal timetable with multi-campus commute buffers. Overrides `schedulePreset` when present. */
  personalSchedule?: PersonalScheduleConfig;
  /** What the student profile put in `personalSchedule`: the part to replace when the profile changes. */
  fromProfile?: { regular: BusyEvent[]; meals: NonNullable<PersonalScheduleConfig['meals']> };
  /** Optional relative exam importance weights per chapter (default: 1.0). */
  chapterWeights?: Partial<Record<CourseId, Record<string, number>>>;
}

export const TERM_CONFIG: TermConfig = {
  appName: 'Kibo',
  termBadge: 'Term',
  sessionTitle: 'Sample Exam Session',
  sessionSubtitle: 'Configure your term in the Setup Wizard, or import JSON / .ics on the Import tab.',
  storageKey: 'kibo:sample:v1',
  period: {
    start: '2027-01-01',
    end: '2027-01-14',
    label: 'Study schedule',
  },
  schedulePreset: 'blocus',
  chapterWeights: {},
};
