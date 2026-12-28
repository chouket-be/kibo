import { COURSES } from '../data';
import { BusyEvent, PersonalScheduleConfig, SchedulePreset, TERM_CONFIG } from '../term.config';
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

export function formatShortDate(dateStr: string, locale = 'en-GB'): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(parseDateStr(dateStr));
}

export function formatWeekdayShort(dateStr: string, locale = 'en-GB'): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(parseDateStr(dateStr));
}

export function formatLongDate(dateStr: string, locale = 'en-GB'): string {
  return new Intl.DateTimeFormat(locale, {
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

/** ISO weekday: 1 = Monday .. 7 = Sunday. */
export function getIsoWeekday(dateStr: string): number {
  const day = parseDateStr(dateStr).getDay();
  return day === 0 ? 7 : day;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Computes study slots and fixed blocks (classes, clustered campus commutes, non-overlapping meals)
 * for a single date from a student's `PersonalScheduleConfig`.
 */
export function computePersonalDay(
  date: string,
  mode: DayMode,
  ps: PersonalScheduleConfig
): { slots: StudySlotTemplate[]; fixedBlocks: ScheduleBlock[] } {
  const isoDay = getIsoWeekday(date);
  const matching: BusyEvent[] = ps.busyEvents
    .filter((ev) => (typeof ev.day === 'number' ? ev.day === isoDay : ev.day === date))
    .slice()
    .sort((a, b) => parseClockToMin(a.start) - parseClockToMin(b.start));

  const fixed: { startMin: number; endMin: number; block: ScheduleBlock }[] = [];

  matching.forEach((ev, idx) => {
    const startMin = parseClockToMin(ev.start);
    const endMin = parseClockToMin(ev.end);
    if (endMin <= startMin) return;
    const site = (ev.campus?.trim() || 'Campus');
    fixed.push({
      startMin,
      endMin,
      block: {
        id: `${date}-cls-${idx}`,
        start: ev.start,
        end: ev.end,
        durationMin: endMin - startMin,
        kind: 'class',
        title: ev.title,
        subtitle: ev.location === 'home' ? 'Online / at home' : ev.location === 'other' ? 'Fixed commitment' : ev.campus?.trim() ? site : 'On campus',
      },
    });
  });

  // Case-insensitive lookup helpers for per-campus commute and symmetric inter-campus transfer times.
  const normalizeCampus = (name: string) => name.trim().toLowerCase();
  const commuteFor = (campus: string): number => {
    const norm = normalizeCampus(campus);
    if (ps.commuteByCampus) {
      for (const [k, v] of Object.entries(ps.commuteByCampus)) {
        if (normalizeCampus(k) === norm && Number.isFinite(v) && v >= 0) return Math.round(v);
      }
    }
    return Math.max(0, Math.round(ps.commuteMin || 0));
  };
  const transferBetween = (fromCampus: string, toCampus: string): number => {
    const a = normalizeCampus(fromCampus);
    const b = normalizeCampus(toCampus);
    if (ps.campusTransfers) {
      for (const [k, v] of Object.entries(ps.campusTransfers)) {
        const parts = k.split('->').map(normalizeCampus);
        if (parts.length === 2 && ((parts[0] === a && parts[1] === b) || (parts[0] === b && parts[1] === a))) {
          if (Number.isFinite(v) && v >= 0) return Math.round(v);
        }
      }
    }
    return Math.max(commuteFor(fromCampus), commuteFor(toCampus));
  };

  // Multi-campus journey tracking:
  // - Home -> Campus: emit outbound commute using campus-specific duration.
  // - Campus A -> Campus A (even across a 4h gap!): ZERO commute — student stays on campus.
  // - Campus A -> Campus B: emit one direct inter-campus transfer.
  // - Campus -> Home (explicit home event or end of day): emit return commute.
  let currentCampus: string | null = null;
  let lastCampusEndMin = 0;
  let commuteIdx = 0;

  for (const ev of matching) {
    const startMin = parseClockToMin(ev.start);
    const endMin = parseClockToMin(ev.end);
    if (endMin <= startMin) continue;
    const locKind = ev.location ?? 'campus';

    if (locKind === 'campus') {
      const site = ev.campus?.trim() || 'Campus';
      if (currentCampus === null) {
        const dur = commuteFor(site);
        if (dur > 0) {
          const goStart = Math.max(0, startMin - dur);
          if (startMin > goStart) {
            fixed.push({
              startMin: goStart,
              endMin: startMin,
              block: {
                id: `${date}-cmt-${commuteIdx++}`,
                start: formatMinToClock(goStart),
                end: formatMinToClock(startMin),
                durationMin: startMin - goStart,
                kind: 'commute',
                title: `Commute to ${site}`,
                subtitle: `${dur}m travel buffer`,
              },
            });
          }
        }
      } else if (normalizeCampus(currentCampus) !== normalizeCampus(site)) {
        const dur = transferBetween(currentCampus, site);
        if (dur > 0) {
          const tStart = Math.max(lastCampusEndMin, startMin - dur);
          if (startMin > tStart) {
            fixed.push({
              startMin: tStart,
              endMin: startMin,
              block: {
                id: `${date}-cmt-${commuteIdx++}`,
                start: formatMinToClock(tStart),
                end: formatMinToClock(startMin),
                durationMin: startMin - tStart,
                kind: 'commute',
                title: `Transfer: ${currentCampus} → ${site}`,
                subtitle: `${startMin - tStart}m inter-campus transfer`,
              },
            });
          }
        }
      }
      currentCampus = site;
      lastCampusEndMin = Math.max(lastCampusEndMin, endMin);
    } else if (locKind === 'home' && currentCampus !== null) {
      const dur = commuteFor(currentCampus);
      if (dur > 0 && lastCampusEndMin < startMin) {
        const backEnd = Math.min(startMin, lastCampusEndMin + dur);
        if (backEnd > lastCampusEndMin) {
          fixed.push({
            startMin: lastCampusEndMin,
            endMin: backEnd,
            block: {
              id: `${date}-cmt-${commuteIdx++}`,
              start: formatMinToClock(lastCampusEndMin),
              end: formatMinToClock(backEnd),
              durationMin: backEnd - lastCampusEndMin,
              kind: 'commute',
              title: `Commute home from ${currentCampus}`,
              subtitle: `${backEnd - lastCampusEndMin}m travel buffer`,
            },
          });
        }
      }
      currentCampus = null;
    }
  }

  if (currentCampus !== null) {
    const dur = commuteFor(currentCampus);
    if (dur > 0) {
      const backEnd = Math.min(23 * 60 + 59, lastCampusEndMin + dur);
      if (backEnd > lastCampusEndMin) {
        fixed.push({
          startMin: lastCampusEndMin,
          endMin: backEnd,
          block: {
            id: `${date}-cmt-${commuteIdx++}`,
            start: formatMinToClock(lastCampusEndMin),
            end: formatMinToClock(backEnd),
            durationMin: backEnd - lastCampusEndMin,
            kind: 'commute',
            title: `Commute home from ${currentCampus}`,
            subtitle: `${backEnd - lastCampusEndMin}m travel buffer`,
          },
        });
      }
    }
  }

  // Add protected meal windows only if they don't overlap any class or commute.
  (ps.meals ?? []).forEach((meal, idx) => {
    const startMin = parseClockToMin(meal.start);
    const endMin = parseClockToMin(meal.end);
    if (endMin <= startMin) return;
    if (fixed.some((f) => overlaps(startMin, endMin, f.startMin, f.endMin))) return;
    fixed.push({
      startMin,
      endMin,
      block: {
        id: `${date}-meal-${idx}`,
        start: meal.start,
        end: meal.end,
        durationMin: endMin - startMin,
        kind: 'meal',
        title: meal.title,
        subtitle: 'Protected break',
      },
    });
  });

  fixed.sort((a, b) => a.startMin - b.startMin);

  if (mode === 'rest') {
    return { slots: [], fixedBlocks: fixed.map((f) => f.block) };
  }

  const winStart = parseClockToMin(ps.dayStart);
  const winEnd = parseClockToMin(ps.dayEnd);
  const blockMin = Math.max(30, ps.blockMin ?? 90);
  const breakMin = Math.max(0, ps.breakMin ?? 15);
  const transitionMin = Math.max(0, Math.min(30, ps.transitionMin ?? 10));
  const minSlotMin = 45;

  // Build free intervals inside [winStart, winEnd], leaving `transitionMin` breathing room around every fixed block.
  const freeWindows: { startMin: number; endMin: number }[] = [];
  let cursor = winStart;
  for (const f of fixed) {
    const padStart = Math.max(0, f.startMin - transitionMin);
    const padEnd = Math.min(23 * 60 + 59, f.endMin + transitionMin);
    if (padEnd <= cursor || padStart >= winEnd) continue;
    if (padStart > cursor) freeWindows.push({ startMin: cursor, endMin: Math.min(padStart, winEnd) });
    cursor = Math.max(cursor, padEnd);
  }
  if (cursor < winEnd) freeWindows.push({ startMin: cursor, endMin: winEnd });

  const allSlots: StudySlotTemplate[] = [];
  for (const win of freeWindows) {
    let cur = win.startMin;
    while (win.endMin - cur >= minSlotMin) {
      const rem = win.endMin - cur;
      const dur = rem <= blockMin + breakMin + 20 ? Math.min(rem, blockMin + 15) : blockMin;
      const end = cur + dur;
      allSlots.push({
        start: formatMinToClock(cur),
        end: formatMinToClock(end),
        durationMin: dur,
        label: cur >= 19 * 60 + 30 ? 'Evening recall' : 'Focused study',
        ...(cur >= 19 * 60 + 30 ? { isEvening: true } : {}),
      });
      cur = end + breakMin;
    }
  }

  const maxNormal = ps.maxDailyStudyMin && ps.maxDailyStudyMin > 0 ? ps.maxDailyStudyMin : Infinity;
  const budget =
    mode === 'light'
      ? Math.min(maxNormal, Math.max(60, Math.round(Math.min(maxNormal, allSlots.reduce((a, s) => a + s.durationMin, 0)) * 0.6)))
      : maxNormal;
  const slots: StudySlotTemplate[] = [];
  let used = 0;
  for (const slot of allSlots) {
    if (slots.length > 0 && used + slot.durationMin > budget) break;
    if (slots.length === 0 && slot.durationMin > budget && budget >= 30) {
      const startMin = parseClockToMin(slot.start);
      const trimmedDur = Math.floor(budget);
      slots.push({
        ...slot,
        end: formatMinToClock(startMin + trimmedDur),
        durationMin: trimmedDur,
      });
      used += trimmedDur;
      break;
    }
    slots.push(slot);
    used += slot.durationMin;
  }

  return { slots, fixedBlocks: fixed.map((f) => f.block) };
}

export function assemblePersonalBlocks(
  date: string,
  fixedBlocks: ScheduleBlock[],
  studyBlocks: (ScheduleBlock | undefined)[],
  dayEnd: string
): ScheduleBlock[] {
  const endMin = parseClockToMin(dayEnd);
  const rawLatest = Math.max(endMin - 15, ...fixedBlocks.map((b) => parseClockToMin(b.end)));
  const merged: ScheduleBlock[] = [
    ...fixedBlocks,
    ...studyBlocks.filter((b): b is ScheduleBlock => !!b),
  ];
  if (rawLatest < 23 * 60 + 59) {
    const checkinStart = Math.max(0, rawLatest);
    const checkinEnd = Math.min(23 * 60 + 59, checkinStart + 15);
    merged.push({
      id: `${date}-ci`,
      start: formatMinToClock(checkinStart),
      end: formatMinToClock(checkinEnd),
      durationMin: checkinEnd - checkinStart,
      kind: 'checkin',
      title: 'End-of-day check-in',
      subtitle: 'Rate day feeling & lessons studied',
    });
  }
  return merged.sort((a, b) => parseClockToMin(a.start) - parseClockToMin(b.start));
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
    const ciStartMin = parseClockToMin(lastEnd);
    const ciEndMin = Math.min(23 * 60 + 59, Math.max(ciStartMin + 20, 20 * 60));
    if (ciEndMin > ciStartMin) {
      blocks.push({
        id: `${date}-ci`,
        start: lastEnd,
        end: formatMinToClock(ciEndMin),
        durationMin: ciEndMin - ciStartMin,
        kind: 'checkin',
        title: 'Post-exam decompression & check-in',
        subtitle: `${exams.length} exams completed today`,
      });
    }
    return blocks;
  }

  const cfg = exams[0];
  const examBlock = examBlocks[0];
  const startMin = parseClockToMin(cfg.timeStart);
  const endMin = parseClockToMin(cfg.timeEnd);

  if (startMin < 12 * 60) {
    const blocks: ScheduleBlock[] = [examBlock];
    let cursor = Math.max(endMin, 10 * 60);
    const pushIfValid = (
      id: string,
      s: number,
      e: number,
      kind: ScheduleBlock['kind'],
      title: string,
      subtitle: string
    ) => {
      const start = Math.max(cursor, s);
      if (e > start) {
        blocks.push({
          id,
          start: formatMinToClock(start),
          end: formatMinToClock(e),
          durationMin: e - start,
          kind,
          title,
          subtitle,
        });
        cursor = e;
      }
    };
    const m1End = Math.min(23 * 60 + 59, cursor + 30);
    if (cursor < 12 * 60 + 30) {
      pushIfValid(`${date}-m1`, cursor, m1End, 'meal', 'Post-exam breakfast', `Take a breath after ${cfg.courseCode}`);
    }
    pushIfValid(`${date}-r1`, 10 * 60 + 30, 12 * 60 + 30, 'relax', 'Recovery & rest', 'Close your notes and recharge');
    pushIfValid(`${date}-m2`, 12 * 60 + 30, 13 * 60 + 30, 'meal', 'Lunch break', 'Well earned');
    pushIfValid(`${date}-r2`, 13 * 60 + 30, 19 * 60 + 15, 'relax', 'Free afternoon', 'Enjoy the break');
    pushIfValid(`${date}-m3`, 19 * 60 + 15, 20 * 60 + 15, 'meal', 'Dinner', 'No timers tonight');
    pushIfValid(`${date}-ci`, 20 * 60 + 15, 22 * 60, 'checkin', 'End-of-day wrap-up', 'Record a quick reflection if you want');
    return blocks;
  }

  const isLateAfternoon = startMin >= 15 * 60 + 30;
  const blocks: ScheduleBlock[] = [];
  const pushBefore = (
    id: string,
    s: number,
    e: number,
    extra: Omit<ScheduleBlock, 'id' | 'start' | 'end' | 'durationMin'>
  ) => {
    const end = Math.min(e, startMin);
    if (end > s) {
      blocks.push({
        id,
        start: formatMinToClock(s),
        end: formatMinToClock(end),
        durationMin: end - s,
        ...extra,
      });
    }
  };

  pushBefore(`${date}-m1`, 10 * 60, 10 * 60 + 30, {
    kind: 'meal',
    title: 'Breakfast',
    subtitle: 'Calm start — check exam essentials',
  });

  if (warmUp[0]) {
    pushBefore(`${date}-wu1`, 10 * 60 + 30, 12 * 60 + 30, {
      kind: 'study',
      courseId: cfg.courseId,
      ...warmUp[0],
      subtitle: 'Light final recall & key formulas (no new heavy theory)',
      purpose: 'exam-warmup',
    });
  }

  pushBefore(`${date}-m2`, 12 * 60 + 30, 13 * 60 + 30, {
    kind: 'meal',
    title: 'Lunch break',
    subtitle: `Eat well before heading to ${cfg.room}`,
  });

  if (isLateAfternoon && warmUp[1]) {
    pushBefore(`${date}-wu2`, 13 * 60 + 30, 14 * 60 + 45, {
      kind: 'study',
      courseId: cfg.courseId,
      ...warmUp[1],
      subtitle: 'Quick mental outline & review',
      purpose: 'exam-warmup',
    });
    pushBefore(`${date}-r1`, 14 * 60 + 45, startMin, {
      kind: 'relax',
      title: 'Transit & calm reset',
      subtitle: `Head to ${cfg.room}`,
    });
  } else {
    pushBefore(`${date}-r1`, 13 * 60 + 30, startMin, {
      kind: 'relax',
      title: 'Transit & calm reset',
      subtitle: 'Arrive early, stay relaxed',
    });
  }

  blocks.push(examBlock);

  let cursor = endMin;
  const pushAfter = (
    id: string,
    s: number,
    e: number,
    kind: ScheduleBlock['kind'],
    title: string,
    subtitle: string
  ) => {
    const start = Math.max(cursor, s);
    const end = Math.min(23 * 60 + 59, e);
    if (end > start) {
      blocks.push({
        id,
        start: formatMinToClock(start),
        end: formatMinToClock(end),
        durationMin: end - start,
        kind,
        title,
        subtitle,
      });
      cursor = end;
    }
  };

  pushAfter(`${date}-r2`, endMin, 19 * 60 + 15, 'relax', 'Post-exam decompression', `Breathe — ${cfg.courseCode} done`);
  pushAfter(`${date}-m3`, 19 * 60 + 15, 20 * 60 + 15, 'meal', 'Dinner break', `Celebrate finishing ${cfg.courseCode}`);
  pushAfter(`${date}-ci`, 20 * 60 + 15, 22 * 60, 'checkin', 'Decompress & quick check-in', 'Log how the exam day felt');

  return blocks;
}

export function isBlockCurrentNow(dateStr: string, start: string, end: string, now = new Date()): boolean {
  if (dateStr !== getTodayDateStr(now)) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return nowMin >= sh * 60 + sm && nowMin < eh * 60 + em;
}
