/** What a calendar says that differs from the courses. Nothing is changed here: the student chooses. */
import { examsOf } from '../../sprint/src/utils/calendarExams';
import { type CourseExams, groupExams, matchCourses } from '../../sprint/src/utils/calendarFill';
import type { CalendarExam } from '../../sprint/src/types/setup';
import type { Catalog } from '../store/catalog';
import { draftOf, updateCourse } from '../store/catalogEdit';
import type { CourseMeta } from '../types/course';
import { parseIcsToBusyEvents } from './icsParser';
import type { ScheduleLang } from './scheduleEngine';

export interface DatedCourse { id: string; code: string; title: string; /** `YYYY-MM-DD`, or empty */ date: string; time: string }

export interface ExamDateReview {
  /** Exam dates the calendar gave. */
  read: number;
  /** Courses whose date or time is none of those the calendar gives for them. */
  matches: { id: string; dates: CalendarExam[] }[];
  /** Exams of the calendar that no course stands for. */
  others: CourseExams[];
}

/** The student's own courses, as the calendar is compared with them. A course of the engine has its card. */
export const datedCourses = (courses: CourseMeta[]): DatedCourse[] =>
  courses.filter((c) => !c.ofEngine).map((c) => {
    const { code, title, date, time } = draftOf(c);
    return { id: c.id, code, title, date, time };
  });

/** The exams a calendar file names, read in the window.
 *  shortcut: timed, single events found by their title only; the engine also reads all-day ones and descriptions. */
export function examsInCalendar(icsText: string, today: string): CalendarExam[] {
  return examsOf(parseIcsToBusyEvents(icsText).events.flatMap((e) => (typeof e.day === 'string'
    ? [{ title: e.title, description: '', categories: '', start: new Date(`${e.day}T${e.start}`), end: new Date(`${e.day}T${e.end}`), allDay: false }]
    : [])), today);
}

/** The catalog with the date of the calendar on a course. Null when the course is gone. */
export function withExamDate(current: Catalog, id: string, exam: CalendarExam, lang: ScheduleLang): Catalog | null {
  const course = current.courses.find((c) => c.id === id);
  if (!course) return null;
  const before = draftOf(course);
  const format = exam.oral === null ? before.format : exam.oral ? 'Oral' : 'Written';
  return updateCourse(current, id, before, { ...before, date: exam.date, time: exam.time || before.time, format }, lang, exam.date);
}

export function reviewExamDates(exams: CalendarExam[], courses: DatedCourse[]): ExamDateReview {
  const groups = groupExams(exams);
  const found = matchCourses(groups, courses);
  const matches = courses.flatMap((c, i) => {
    const g = found[i];
    // An oral window holds the student's own slot
    const holds = (d: CalendarExam) => !d.time || d.time === c.time || (!!d.window && c.time >= d.window[0] && c.time <= d.window[1]);
    return !g || g.dates.some((d) => d.date === c.date && holds(d)) ? [] : [{ id: c.id, dates: g.dates }];
  });
  const used = new Set(found.flatMap((g) => g?.key ?? []));
  return { read: exams.length, matches, others: groups.filter((g) => !used.has(g.key)) };
}
