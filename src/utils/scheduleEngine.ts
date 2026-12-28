import { COURSES } from '../data';
import { TERM_CONFIG } from '../term.config';
import { CourseId, CourseMeta } from '../types/course';
import { DayMode, ScheduleBlock } from '../types/schedule';

export const BLOCUS_START = TERM_CONFIG.period.start;
export const BLOCUS_END = TERM_CONFIG.period.end;

export interface ExamDayConfig {
  courseId: CourseId;
  courseCode: string;
  isOral: boolean;
  timeStart: string;
  timeEnd: string;
  room: string;
  format: string;
}

function parseClockToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function parseExamTimes(course: CourseMeta): { timeStart: string; timeEnd: string } {
  if (course.exam.examDay) {
    return { timeStart: course.exam.examDay.timeStart, timeEnd: course.exam.examDay.timeEnd };
  }
  const matches = course.exam.timeLabel.match(/\b(\d{1,2}:\d{2})\b/g);
  if (matches && matches.length >= 2) {
    return { timeStart: matches[0].padStart(5, '0'), timeEnd: matches[1].padStart(5, '0') };
  }
  if (matches && matches.length === 1) {
    const start = matches[0].padStart(5, '0');
    const startMin = parseClockToMin(start);
    const durMin = course.exam.format === 'Oral' ? 20 : 120;
    const endH = String(Math.floor((startMin + durMin) / 60) % 24).padStart(2, '0');
    const endM = String((startMin + durMin) % 60).padStart(2, '0');
    return { timeStart: start, timeEnd: `${endH}:${endM}` };
  }
  return { timeStart: '09:00', timeEnd: '12:00' };
}

function buildExamDayMap(courses: CourseMeta[]): {
  examDates: Record<string, ExamDayConfig>;
  courseExamDate: Record<CourseId, string>;
} {
  const examDates: Record<string, ExamDayConfig> = {};
  const courseExamDate: Record<CourseId, string> = {};

  for (const course of courses) {
    const dateKey = course.exam.dateIso.slice(0, 10);
    const { timeStart, timeEnd } = parseExamTimes(course);
    const format =
      course.exam.examDay?.formatSummary ??
      (course.exam.conditions
        ? `${course.exam.format} (${course.exam.durationLabel}) · ${course.exam.conditions}`
        : `${course.exam.format} (${course.exam.durationLabel})`);

    courseExamDate[course.id] = dateKey;
    examDates[dateKey] = {
      courseId: course.id,
      courseCode: course.code,
      isOral: course.exam.format === 'Oral',
      timeStart,
      timeEnd,
      room: course.exam.room,
      format,
    };
  }

  return { examDates, courseExamDate };
}

const DERIVED_EXAMS = buildExamDayMap(COURSES);

export const EXAM_DATES: Record<string, ExamDayConfig> = DERIVED_EXAMS.examDates;
export const COURSE_EXAM_DATE: Record<CourseId, string> = DERIVED_EXAMS.courseExamDate;

export interface StudySlotTemplate {
  start: string;
  end: string;
  durationMin: number;
  label: string;
  isEvening?: boolean;
}

export function lessonKey(courseId: CourseId, chapterId: string): string {
  return `${courseId}:${chapterId}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayDateStr(now = new Date()): string {
  return toDateStr(now);
}

export function formatShortDate(dateStr: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(parseDateStr(dateStr));
}

export function formatWeekdayShort(dateStr: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(parseDateStr(dateStr));
}

export function formatLongDate(dateStr: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parseDateStr(dateStr));
}

export function enumerateDates(startStr: string, endStr: string): string[] {
  const out: string[] = [];
  const cur = parseDateStr(startStr);
  const end = parseDateStr(endStr);
  while (cur.getTime() <= end.getTime()) {
    out.push(toDateStr(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

export const NORMAL_STUDY_SLOTS: StudySlotTemplate[] = [
  { start: '10:30', end: '12:30', durationMin: 120, label: 'Peak focus' },
  { start: '13:30', end: '15:15', durationMin: 105, label: 'Deep work' },
  { start: '15:45', end: '17:30', durationMin: 105, label: 'Practice & exercises' },
  { start: '18:00', end: '19:15', durationMin: 75, label: 'Consolidation' },
  { start: '20:15', end: '21:40', durationMin: 85, label: 'Evening recall', isEvening: true },
];

export const LIGHT_STUDY_SLOTS: StudySlotTemplate[] = [
  { start: '10:30', end: '12:30', durationMin: 120, label: 'Morning focus' },
  { start: '13:30', end: '15:15', durationMin: 105, label: 'Afternoon session' },
  { start: '15:45', end: '17:15', durationMin: 90, label: 'Light consolidation' },
];

export function makeFixedBlocks(
  date: string,
  mode: DayMode,
  studyBlocks: (ScheduleBlock | undefined)[]
): ScheduleBlock[] {
  if (mode === 'rest') {
    return [
      { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: 'Breakfast', subtitle: 'Slow morning — no studying today' },
      { id: `${date}-r1`, start: '10:30', end: '12:30', durationMin: 120, kind: 'relax', title: 'Free rest & recovery', subtitle: 'Recharge offline' },
      { id: `${date}-m2`, start: '12:30', end: '13:30', durationMin: 60, kind: 'meal', title: 'Lunch break', subtitle: 'Full meal away from desk' },
      { id: `${date}-r2`, start: '13:30', end: '19:15', durationMin: 345, kind: 'relax', title: 'Afternoon off', subtitle: 'Rest, sport, or time with friends & family' },
      { id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: 'Dinner break', subtitle: 'Unwind' },
      { id: `${date}-ci`, start: '21:40', end: '22:00', durationMin: 20, kind: 'checkin', title: 'Optional check-in', subtitle: 'Log how rested you feel' },
    ];
  }

  if (mode === 'light') {
    const blocks: (ScheduleBlock | undefined)[] = [
      { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: 'Breakfast & plan review', subtitle: 'Light day pacing' },
      studyBlocks[0],
      { id: `${date}-m2`, start: '12:30', end: '13:30', durationMin: 60, kind: 'meal', title: 'Lunch break', subtitle: 'Step away from screens' },
      studyBlocks[1],
      { id: `${date}-r1`, start: '15:15', end: '15:45', durationMin: 30, kind: 'relax', title: 'Afternoon recharge', subtitle: 'Walk, stretch, or coffee' },
      studyBlocks[2],
      { id: `${date}-r2`, start: '17:15', end: '19:15', durationMin: 120, kind: 'relax', title: 'Evening free time', subtitle: 'Light day — rest before dinner' },
      { id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: 'Dinner break', subtitle: 'Proper break' },
      { id: `${date}-ci`, start: '21:40', end: '22:00', durationMin: 20, kind: 'checkin', title: 'End-of-day check-in', subtitle: 'Rate your day & lessons' },
    ];
    return blocks.filter((b): b is ScheduleBlock => !!b);
  }

  // Normal 10:00–22:00 day: 3 meal breaks + 2 relax breaks + 5 study blocks + check-in
  const blocks: (ScheduleBlock | undefined)[] = [
    { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: 'Breakfast & plan review', subtitle: 'Set intentions for the day' },
    studyBlocks[0],
    { id: `${date}-m2`, start: '12:30', end: '13:30', durationMin: 60, kind: 'meal', title: 'Lunch break', subtitle: 'Full meal away from your desk' },
    studyBlocks[1],
    { id: `${date}-r1`, start: '15:15', end: '15:45', durationMin: 30, kind: 'relax', title: 'Afternoon recharge', subtitle: 'Short walk or screen-free reset' },
    studyBlocks[2],
    { id: `${date}-r2`, start: '17:30', end: '18:00', durationMin: 30, kind: 'relax', title: 'Pre-evening reset', subtitle: 'Stretch, hydrate, clear your head' },
    studyBlocks[3],
    { id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: 'Dinner break', subtitle: 'Unplug completely' },
    studyBlocks[4],
    { id: `${date}-ci`, start: '21:40', end: '22:00', durationMin: 20, kind: 'checkin', title: 'End-of-day check-in', subtitle: 'Rate day feeling & each lesson studied' },
  ];
  return blocks.filter((b): b is ScheduleBlock => !!b);
}

export function buildExamDayBlocks(
  date: string,
  cfg: ExamDayConfig,
  warmUp: Pick<ScheduleBlock, 'chapterId' | 'chapterNum' | 'title'>[]
): ScheduleBlock[] {
  const startMin = parseClockToMin(cfg.timeStart);
  const endMin = parseClockToMin(cfg.timeEnd);
  const examDuration = Math.max(15, endMin - startMin);
  const examTitle = cfg.isOral ? `${cfg.courseCode} Oral Exam` : `${cfg.courseCode} Exam`;
  const examBlock: ScheduleBlock = {
    id: `${date}-ex`,
    start: cfg.timeStart,
    end: cfg.timeEnd,
    durationMin: examDuration,
    kind: 'exam',
    courseId: cfg.courseId,
    title: examTitle,
    subtitle: `${cfg.format} · ${cfg.room}`,
  };

  // Morning exam: exam first, then recovery and meals
  if (startMin < 12 * 60) {
    return [
      examBlock,
      { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: 'Post-exam breakfast', subtitle: `Take a breath after ${cfg.courseCode}` },
      { id: `${date}-r1`, start: '10:30', end: '12:30', durationMin: 120, kind: 'relax', title: 'Recovery & rest', subtitle: 'Close your notes and recharge' },
      { id: `${date}-m2`, start: '12:30', end: '13:30', durationMin: 60, kind: 'meal', title: 'Lunch break', subtitle: 'Well earned' },
      { id: `${date}-r2`, start: '13:30', end: '19:15', durationMin: 345, kind: 'relax', title: 'Free afternoon', subtitle: 'Enjoy the break' },
      { id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: 'Dinner', subtitle: 'No timers tonight' },
      { id: `${date}-ci`, start: '20:15', end: '22:00', durationMin: 105, kind: 'checkin', title: 'End-of-day wrap-up', subtitle: 'Record a quick reflection if you want' },
    ];
  }

  // Late afternoon exam: breakfast + two light warm-ups (if available) + transit + exam + decompression
  const isLateAfternoon = startMin >= 15 * 60 + 30;
  const blocks: ScheduleBlock[] = [
    { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: 'Breakfast', subtitle: 'Calm start — check exam essentials' },
  ];

  if (warmUp[0]) {
    blocks.push({
      id: `${date}-wu1`,
      start: '10:30',
      end: '12:30',
      durationMin: 120,
      kind: 'study',
      courseId: cfg.courseId,
      ...warmUp[0],
      subtitle: 'Light final recall & key formulas (no new heavy theory)',
      purpose: 'exam-warmup',
    });
  }

  blocks.push({
    id: `${date}-m2`,
    start: '12:30',
    end: '13:30',
    durationMin: 60,
    kind: 'meal',
    title: 'Lunch break',
    subtitle: `Eat well before heading to ${cfg.room}`,
  });

  if (isLateAfternoon && warmUp[1]) {
    blocks.push({
      id: `${date}-wu2`,
      start: '13:30',
      end: '14:45',
      durationMin: 75,
      kind: 'study',
      courseId: cfg.courseId,
      ...warmUp[1],
      subtitle: 'Quick mental outline & review',
      purpose: 'exam-warmup',
    });
    blocks.push({
      id: `${date}-r1`,
      start: '14:45',
      end: cfg.timeStart,
      durationMin: Math.max(0, startMin - (14 * 60 + 45)),
      kind: 'relax',
      title: 'Transit & calm reset',
      subtitle: `Head to ${cfg.room}`,
    });
  } else {
    blocks.push({
      id: `${date}-r1`,
      start: '13:30',
      end: cfg.timeStart,
      durationMin: Math.max(0, startMin - (13 * 60 + 30)),
      kind: 'relax',
      title: 'Transit & calm reset',
      subtitle: 'Arrive early, stay relaxed',
    });
  }

  blocks.push(examBlock);
  blocks.push({ id: `${date}-r2`, start: cfg.timeEnd, end: '19:15', durationMin: Math.max(0, 19 * 60 + 15 - endMin), kind: 'relax', title: 'Post-exam decompression', subtitle: `Breathe — ${cfg.courseCode} done` });
  blocks.push({ id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: 'Dinner break', subtitle: `Celebrate finishing ${cfg.courseCode}` });
  blocks.push({ id: `${date}-ci`, start: '20:15', end: '22:00', durationMin: 105, kind: 'checkin', title: 'Decompress & quick check-in', subtitle: 'Log how the exam day felt' });

  return blocks;
}

export function isBlockCurrentNow(dateStr: string, start: string, end: string, now = new Date()): boolean {
  if (dateStr !== getTodayDateStr(now)) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return nowMin >= sh * 60 + sm && nowMin < eh * 60 + em;
}
