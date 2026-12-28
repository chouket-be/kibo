import { COURSES } from '../data';
import { SchedulePreset, TERM_CONFIG } from '../term.config';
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

function formatMinToClock(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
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
    return { timeStart: start, timeEnd: formatMinToClock(startMin + durMin) };
  }
  return { timeStart: '09:00', timeEnd: '12:00' };
}

export function isTbaExamDate(dateIso: string | undefined): boolean {
  if (!dateIso) return true;
  const trimmed = dateIso.trim();
  return !trimmed || trimmed.toUpperCase() === 'TBA' || !/^\d{4}-\d{2}-\d{2}/.test(trimmed);
}

export function buildExamDayMap(
  courses: CourseMeta[],
  fallbackEndDate = TERM_CONFIG.period.end
): {
  examDates: Record<string, ExamDayConfig[]>;
  courseExamDate: Record<CourseId, string>;
} {
  const examDates: Record<string, ExamDayConfig[]> = {};
  const courseExamDate: Record<CourseId, string> = {};

  for (const course of courses) {
    if (isTbaExamDate(course.exam.dateIso)) {
      courseExamDate[course.id] = fallbackEndDate;
      continue;
    }
    const dateKey = course.exam.dateIso.slice(0, 10);
    const { timeStart, timeEnd } = parseExamTimes(course);
    const format =
      course.exam.examDay?.formatSummary ??
      (course.exam.conditions
        ? `${course.exam.format} (${course.exam.durationLabel}) · ${course.exam.conditions}`
        : `${course.exam.format} (${course.exam.durationLabel})`);

    courseExamDate[course.id] = dateKey;
    const cfg: ExamDayConfig = {
      courseId: course.id,
      courseCode: course.code,
      isOral: course.exam.format === 'Oral',
      timeStart,
      timeEnd,
      room: course.exam.room,
      format,
    };
    if (!examDates[dateKey]) examDates[dateKey] = [];
    examDates[dateKey].push(cfg);
  }

  for (const list of Object.values(examDates)) {
    list.sort((a, b) => a.timeStart.localeCompare(b.timeStart));
  }

  return { examDates, courseExamDate };
}

const DERIVED_EXAMS = buildExamDayMap(COURSES);

export const EXAM_DATES: Record<string, ExamDayConfig[]> = DERIVED_EXAMS.examDates;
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

function isWeekendDate(dateStr: string): boolean {
  const day = parseDateStr(dateStr).getDay();
  return day === 0 || day === 6;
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

const EARLY_NORMAL_SLOTS: StudySlotTemplate[] = [
  { start: '08:30', end: '10:30', durationMin: 120, label: 'Peak focus' },
  { start: '11:00', end: '12:45', durationMin: 105, label: 'Deep work' },
  { start: '13:45', end: '15:30', durationMin: 105, label: 'Practice & exercises' },
  { start: '16:00', end: '17:15', durationMin: 75, label: 'Consolidation' },
  { start: '17:45', end: '19:10', durationMin: 85, label: 'Evening recall', isEvening: true },
];

const EARLY_LIGHT_SLOTS: StudySlotTemplate[] = [
  { start: '08:30', end: '10:30', durationMin: 120, label: 'Morning focus' },
  { start: '11:00', end: '12:45', durationMin: 105, label: 'Midday session' },
  { start: '13:45', end: '15:15', durationMin: 90, label: 'Light consolidation' },
];

const SEMESTER_WEEKDAY_SLOTS: StudySlotTemplate[] = [
  { start: '18:00', end: '19:30', durationMin: 90, label: 'Evening study' },
  { start: '20:00', end: '21:15', durationMin: 75, label: 'Evening recall', isEvening: true },
];

const SEMESTER_WEEKDAY_LIGHT_SLOTS: StudySlotTemplate[] = [
  { start: '18:30', end: '20:00', durationMin: 90, label: 'Light evening review', isEvening: true },
];

const SEMESTER_WEEKEND_SLOTS: StudySlotTemplate[] = [
  { start: '10:00', end: '12:00', durationMin: 120, label: 'Morning focus' },
  { start: '13:30', end: '15:15', durationMin: 105, label: 'Afternoon session' },
  { start: '15:45', end: '17:15', durationMin: 90, label: 'Consolidation' },
];

const SEMESTER_WEEKEND_LIGHT_SLOTS: StudySlotTemplate[] = [
  { start: '10:00', end: '12:00', durationMin: 120, label: 'Morning focus' },
  { start: '13:30', end: '15:00', durationMin: 90, label: 'Light afternoon review' },
];

export function getStudySlotsForDate(
  date: string,
  mode: DayMode,
  preset: SchedulePreset = TERM_CONFIG.schedulePreset ?? 'blocus'
): StudySlotTemplate[] {
  if (mode === 'rest') return [];
  if (preset === 'early') return mode === 'light' ? EARLY_LIGHT_SLOTS : EARLY_NORMAL_SLOTS;
  if (preset === 'semester') {
    if (isWeekendDate(date)) return mode === 'light' ? SEMESTER_WEEKEND_LIGHT_SLOTS : SEMESTER_WEEKEND_SLOTS;
    return mode === 'light' ? SEMESTER_WEEKDAY_LIGHT_SLOTS : SEMESTER_WEEKDAY_SLOTS;
  }
  return mode === 'light' ? LIGHT_STUDY_SLOTS : NORMAL_STUDY_SLOTS;
}

export function makeFixedBlocks(
  date: string,
  mode: DayMode,
  studyBlocks: (ScheduleBlock | undefined)[],
  preset: SchedulePreset = TERM_CONFIG.schedulePreset ?? 'blocus'
): ScheduleBlock[] {
  if (preset === 'semester') {
    if (mode === 'rest') {
      return [
        { id: `${date}-r1`, start: '18:00', end: '21:15', durationMin: 195, kind: 'relax', title: 'Rest evening', subtitle: 'No studying scheduled tonight' },
        { id: `${date}-ci`, start: '21:15', end: '21:30', durationMin: 15, kind: 'checkin', title: 'Optional check-in', subtitle: 'Log how rested you feel' },
      ];
    }
    if (isWeekendDate(date)) {
      const blocks: (ScheduleBlock | undefined)[] = [
        studyBlocks[0],
        { id: `${date}-m1`, start: '12:00', end: '13:30', durationMin: 90, kind: 'meal', title: 'Lunch break', subtitle: 'Step away from your desk' },
        studyBlocks[1],
        mode === 'normal' ? { id: `${date}-r1`, start: '15:15', end: '15:45', durationMin: 30, kind: 'relax', title: 'Afternoon recharge', subtitle: 'Walk, stretch, or coffee' } : undefined,
        mode === 'normal' ? studyBlocks[2] : undefined,
        { id: `${date}-ci`, start: mode === 'normal' ? '17:15' : '15:00', end: mode === 'normal' ? '17:35' : '15:20', durationMin: 20, kind: 'checkin', title: 'Weekend check-in', subtitle: 'Rate your week & lessons' },
      ];
      return blocks.filter((b): b is ScheduleBlock => !!b);
    }
    const blocks: (ScheduleBlock | undefined)[] = [
      studyBlocks[0],
      mode === 'normal' ? { id: `${date}-m1`, start: '19:30', end: '20:00', durationMin: 30, kind: 'meal', title: 'Dinner break', subtitle: 'Quick break away from screens' } : undefined,
      mode === 'normal' ? studyBlocks[1] : undefined,
      { id: `${date}-ci`, start: mode === 'normal' ? '21:15' : '20:00', end: mode === 'normal' ? '21:30' : '20:15', durationMin: 15, kind: 'checkin', title: 'Evening check-in', subtitle: 'Rate your session' },
    ];
    return blocks.filter((b): b is ScheduleBlock => !!b);
  }

  if (preset === 'early') {
    if (mode === 'rest') {
      return [
        { id: `${date}-m1`, start: '08:00', end: '08:30', durationMin: 30, kind: 'meal', title: 'Breakfast', subtitle: 'Slow morning — no studying today' },
        { id: `${date}-r1`, start: '08:30', end: '12:45', durationMin: 255, kind: 'relax', title: 'Free rest & recovery', subtitle: 'Recharge offline' },
        { id: `${date}-m2`, start: '12:45', end: '13:45', durationMin: 60, kind: 'meal', title: 'Lunch break', subtitle: 'Full meal away from desk' },
        { id: `${date}-r2`, start: '13:45', end: '19:10', durationMin: 325, kind: 'relax', title: 'Afternoon off', subtitle: 'Rest, sport, or time with friends' },
        { id: `${date}-ci`, start: '19:10', end: '19:30', durationMin: 20, kind: 'checkin', title: 'Optional check-in', subtitle: 'Log how rested you feel' },
      ];
    }
    const blocks: (ScheduleBlock | undefined)[] = [
      { id: `${date}-m1`, start: '08:00', end: '08:30', durationMin: 30, kind: 'meal', title: 'Breakfast & plan review', subtitle: 'Early bird start' },
      studyBlocks[0],
      { id: `${date}-r1`, start: '10:30', end: '11:00', durationMin: 30, kind: 'relax', title: 'Morning recharge', subtitle: 'Stretch or short walk' },
      studyBlocks[1],
      { id: `${date}-m2`, start: '12:45', end: '13:45', durationMin: 60, kind: 'meal', title: 'Lunch break', subtitle: 'Full meal away from desk' },
      studyBlocks[2],
      mode === 'normal' ? { id: `${date}-r2`, start: '15:30', end: '16:00', durationMin: 30, kind: 'relax', title: 'Afternoon reset', subtitle: 'Clear your head' } : undefined,
      mode === 'normal' ? studyBlocks[3] : undefined,
      mode === 'normal' ? { id: `${date}-m3`, start: '17:15', end: '17:45', durationMin: 30, kind: 'meal', title: 'Snack / early dinner break', subtitle: 'Unplug briefly' } : undefined,
      mode === 'normal' ? studyBlocks[4] : undefined,
      { id: `${date}-ci`, start: '19:10', end: '19:30', durationMin: 20, kind: 'checkin', title: 'End-of-day check-in', subtitle: 'Rate day feeling & each lesson studied' },
    ];
    return blocks.filter((b): b is ScheduleBlock => !!b);
  }

  // Default 'blocus' preset (10:00–22:00)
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
  examsInput: ExamDayConfig | ExamDayConfig[],
  warmUp: Pick<ScheduleBlock, 'chapterId' | 'chapterNum' | 'title'>[]
): ScheduleBlock[] {
  const exams = (Array.isArray(examsInput) ? examsInput : [examsInput]).slice().sort((a, b) => a.timeStart.localeCompare(b.timeStart));
  const examBlocks: ScheduleBlock[] = exams.map((cfg, idx) => {
    const startMin = parseClockToMin(cfg.timeStart);
    const endMin = parseClockToMin(cfg.timeEnd);
    return {
      id: `${date}-ex-${idx}`,
      start: cfg.timeStart,
      end: cfg.timeEnd,
      durationMin: Math.max(15, endMin - startMin),
      kind: 'exam',
      courseId: cfg.courseId,
      title: cfg.isOral ? `${cfg.courseCode} Oral Exam` : `${cfg.courseCode} Exam`,
      subtitle: `${cfg.format} · ${cfg.room}`,
    };
  });

  // Multiple exams on the same day: keep timeline crisp with all exam blocks + breaks between them
  if (exams.length > 1) {
    const blocks: ScheduleBlock[] = [];
    for (let i = 0; i < examBlocks.length; i++) {
      blocks.push(examBlocks[i]);
      const curEnd = parseClockToMin(exams[i].timeEnd);
      const next = exams[i + 1];
      if (next) {
        const nextStart = parseClockToMin(next.timeStart);
        if (nextStart > curEnd) {
          blocks.push({
            id: `${date}-gap-${i}`,
            start: exams[i].timeEnd,
            end: next.timeStart,
            durationMin: nextStart - curEnd,
            kind: 'relax',
            title: 'Reset between exams',
            subtitle: `Next: ${next.courseCode} in ${next.room}`,
          });
        }
      }
    }
    const lastEnd = exams[exams.length - 1].timeEnd;
    blocks.push({
      id: `${date}-ci`,
      start: lastEnd,
      end: formatMinToClock(Math.max(parseClockToMin(lastEnd) + 20, 20 * 60)),
      durationMin: 20,
      kind: 'checkin',
      title: 'Post-exam decompression & check-in',
      subtitle: `${exams.length} exams completed today`,
    });
    return blocks;
  }

  const cfg = exams[0];
  const examBlock = examBlocks[0];
  const startMin = parseClockToMin(cfg.timeStart);
  const endMin = parseClockToMin(cfg.timeEnd);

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
