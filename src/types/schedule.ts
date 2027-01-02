import { CourseId } from './course';

export type DayMode = 'normal' | 'light' | 'rest';

export type ScheduleBlockKind = 'study' | 'meal' | 'relax' | 'exam' | 'checkin' | 'class' | 'commute';

export type StudyPurpose = 'learn' | 'practice' | 'reinforce' | 'review' | 'oral-prep' | 'exam-warmup';

export interface ScheduleBlock {
  id: string;
  start: string; // "HH:MM"
  end: string; // "HH:MM"
  durationMin: number;
  kind: ScheduleBlockKind;
  title: string;
  subtitle?: string;
  courseId?: CourseId;
  chapterId?: string;
  chapterNum?: number;
  purpose?: StudyPurpose;
  adaptiveReason?: string;
  slot?: number; // index of the study slot in the day
  done?: boolean;
  missed?: boolean;
  pinned?: boolean;
}

export interface PlannedSession {
  slot: number;
  /** Times of the slot when it was planned. Older plans have only the index. */
  start?: string;
  end?: string;
  key: string; // `${courseId}:${chapterId}`
  purpose: StudyPurpose;
  reason?: string;
  /** The language `reason` was written in: a day kept from before is read in the current one. */
  reasonLang?: 'en' | 'fr';
  done?: boolean;
  pinned?: boolean;
}

/** Plan of one day, kept so that it does not change while the student works. */
export interface DayPlan {
  frozen: boolean; // false: the free slots are planned again
  slots: PlannedSession[];
}

/** Sessions fixed by the student: date -> slot -> chapter key */
export type Pins = Record<string, Record<number, string>>;

export interface LessonFeedback {
  key: string; // `${courseId}:${chapterId}`
  courseId: CourseId;
  chapterId: string;
  chapterTitle: string;
  score: number; // 0..100
}

export interface DayFeedback {
  date: string; // "YYYY-MM-DD"
  dayFeeling: number; // 0..100
  lessons: Record<string, LessonFeedback>;
  /** Off-plan activity explicitly deselected in the check-in. */
  excluded?: string[];
  note: string;
  savedAt: number;
}

export interface DailySchedule {
  date: string; // "YYYY-MM-DD"
  dayIndex: number; // 0-based
  totalDays: number;
  mode: DayMode;
  isExamDay: boolean;
  examCourseId?: CourseId;
  recoveryMode: boolean;
  adaptiveNote?: string;
  blocks: ScheduleBlock[];
  /** Session slots the student emptied, to put back. */
  freed?: { slot: number; start: string; end: string }[];
  /** A recall offered on an exam day. Never part of the plan: not projected, never missed. */
  optional?: ScheduleBlock;
  feedback?: DayFeedback;
}
