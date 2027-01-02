/** What a calendar says that differs from the courses. Nothing is changed here: the student chooses. */
import { type CourseExams, groupExams, matchCourses } from '../../sprint/src/utils/calendarFill';
import type { CalendarExam } from '../../sprint/src/types/setup';

export interface DatedCourse { id: string; code: string; title: string; /** `YYYY-MM-DD`, or empty */ date: string; time: string }

export interface ExamDateReview {
  /** Exam dates the calendar gave. */
  read: number;
  /** Courses whose date or time is none of those the calendar gives for them. */
  matches: { id: string; dates: CalendarExam[] }[];
  /** Exams of the calendar that no course stands for. */
  others: CourseExams[];
}

export function reviewExamDates(exams: CalendarExam[], courses: DatedCourse[]): ExamDateReview {
  const groups = groupExams(exams);
  const found = matchCourses(groups, courses);
  const matches = courses.flatMap((c, i) => {
    const g = found[i];
    return !g || g.dates.some((d) => d.date === c.date && (!d.time || d.time === c.time)) ? [] : [{ id: c.id, dates: g.dates }];
  });
  const used = new Set(found.flatMap((g) => g?.key ?? []));
  return { read: exams.length, matches, others: groups.filter((g) => !used.has(g.key)) };
}
