import assert from 'node:assert/strict';
import type { CalendarExam } from '../sprint/src/types/setup';
import { type DatedCourse, examsInCalendar, reviewExamDates } from '../src/utils/examDateReview';

const exam = (title: string, date: string, time = '09:00', code = ''): CalendarExam => ({ title, code, date, time, minutes: 120, window: null, oral: null });
const course = (id: string, title: string, date = '', time = '', code = ''): DatedCourse => ({ id, title, date, time, code });
const offered = (exams: CalendarExam[], courses: DatedCourse[]) =>
  reviewExamDates(exams, courses).matches.map((m) => [m.id, m.dates.map((d) => `${d.date} ${d.time}`)]);

// The same date asks nothing, whether the calendar gives a time or not
assert.deepEqual(offered([exam('Droit', '2027-01-08')], [course('d', 'Droit', '2027-01-08', '09:00')]), []);
assert.deepEqual(offered([exam('Droit', '2027-01-08', '')], [course('d', 'Droit', '2027-01-08', '14:00')]), []);

// Another day, or another time the same day, is offered and counted
assert.deepEqual(offered([exam('Droit', '2027-01-11')], [course('d', 'Droit', '2027-01-08', '09:00')]), [['d', ['2027-01-11 09:00']]]);
assert.deepEqual(offered([exam('Droit', '2027-01-08', '14:00')], [course('d', 'Droit', '2027-01-08', '09:00')]), [['d', ['2027-01-08 14:00']]]);
assert.equal(reviewExamDates([exam('Droit', '2027-01-08')], [course('d', 'Droit', '2027-01-08', '09:00')]).read, 1);

// The student's own slot inside an oral window is the same exam; outside it is not
const oral = { ...exam('Droit', '2027-01-08', '08:00'), window: ['08:00', '18:00'] as [string, string] };
assert.deepEqual(offered([oral], [course('d', 'Droit', '2027-01-08', '10:00')]), []);
assert.equal(offered([oral], [course('d', 'Droit', '2027-01-08', '19:00')]).length, 1);

// A course without a date is offered what was read; several dates are all left to the student
const two = [exam('Droit', '2027-01-11'), exam('Droit', '2027-01-20')];
assert.deepEqual(offered(two, [course('d', 'Droit')]), [['d', ['2027-01-11 09:00', '2027-01-20 09:00']]]);
assert.deepEqual(offered(two, [course('d', 'Droit', '2027-01-20', '09:00')]), []);
assert.equal(reviewExamDates(two, []).read, 2);

// Accents and codes do not hide a course
assert.deepEqual(offered([exam('Économie générale', '2027-01-11')], [course('e', 'economie generale', '2027-01-08')]).length, 1);
assert.deepEqual(offered([exam('ECON1101 — examen', '2027-01-11', '09:00', 'ECON1101')], [course('e', 'Micro', '2027-01-08', '', 'ECON 1101')]).length, 1);

// When two exams could be meant, nothing is offered on the course and neither exam is lost
const ambiguous = reviewExamDates(
  [exam('Droit des affaires', '2027-01-11'), exam('Droit des sociétés', '2027-01-12')],
  [course('d', 'Droit des', '2027-01-08')],
);
assert.deepEqual([ambiguous.matches, ambiguous.others.map((g) => g.title)], [[], ['Droit des affaires', 'Droit des sociétés']]);

// A course of the calendar nobody has is listed, and nothing given is changed
const exams = [exam('Droit', '2027-01-11'), exam('Chimie', '2027-01-12')];
const mine = [course('d', 'Droit', '2027-01-08', '09:00')];
const before = JSON.stringify([exams, mine]);
assert.deepEqual(reviewExamDates(exams, mine).others.map((g) => g.title), ['Chimie']);
assert.equal(JSON.stringify([exams, mine]), before);

// A calendar file imported in the window: its exam is found among the classes
const vevent = (summary: string, start: string, extra = '') => `BEGIN:VEVENT\nUID:${start}\nSUMMARY:${summary}\nDTSTART:${start}00\nDTEND:${start.slice(0, 9)}235900\n${extra}END:VEVENT\n`;
const ics = `BEGIN:VCALENDAR\n${vevent('Examen : Droit', '20270111T1400')}${vevent('CM Droit', '20270105T0900')}END:VCALENDAR`;
assert.deepEqual(offered(examsInCalendar(ics, '2027-01-02'), mine), [['d', ['2027-01-11 14:00']]]);

console.log('Exam date review: ok');
