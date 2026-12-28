import type { CourseMeta } from '../types/course';
import { getTodayDateStr, isTbaExamDate, readExamTimes } from './scheduleEngine';

/** Exam dates are wall-clock dates of the student, as the planner reads them: an offset is not converted. */
const examDay = (course: CourseMeta): string | null => {
  const { dateIso } = course.exam;
  if (isTbaExamDate(dateIso)) return null;
  const day = dateIso.trim().slice(0, 10);
  return Number.isNaN(Date.parse(day)) ? null : day;
};

/** Latest time written for the exam ("08:30 welcome, 09:00 - 12:00" ends at 12:00); null when none makes sense. */
function examEnd(course: CourseMeta): string | null {
  const times = readExamTimes(course);
  if (!times) return null;
  const written = course.exam.examDay ? [] : (course.exam.timeLabel.match(/\b\d{1,2}:\d{2}\b/g) ?? []);
  const end = [times.timeEnd, ...written].map((x) => x.padStart(5, '0')).sort().at(-1)!;
  return end > times.timeStart.padStart(5, '0') ? end : null;
}

export function isExamPast(course: CourseMeta, now: Date): boolean {
  const day = examDay(course);
  if (!day) return false;
  const today = getTodayDateStr(now);
  if (day !== today) return day < today;
  const end = examEnd(course);
  return Boolean(end) && now.toTimeString().slice(0, 5) >= end!;
}

export const activeCourses = (courses: CourseMeta[], now: Date) => courses.filter((c) => !isExamPast(c, now));

export function isSessionOver(courses: CourseMeta[], period: { end: string }, now: Date): boolean {
  return getTodayDateStr(now) > period.end || (courses.length > 0 && courses.every((c) => isExamPast(c, now)));
}

/** Course of the nearest dated exam still ahead. */
export function nextExam(courses: CourseMeta[], now: Date): CourseMeta | undefined {
  const key = (c: CourseMeta) => `${examDay(c)} ${readExamTimes(c)?.timeStart ?? ''}`;
  return activeCourses(courses, now)
    .filter(examDay)
    .sort((a, b) => key(a).localeCompare(key(b)))[0];
}
