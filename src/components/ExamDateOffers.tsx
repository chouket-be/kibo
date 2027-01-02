import { useState } from 'react';
import type { CalendarExam } from '../../sprint/src/types/setup';
import { fmt, useI18n } from '../i18n';
import type { DatedCourse, ExamDateReview } from '../utils/examDateReview';

/** Dates the student chose not to take: they stay away while the window is open. */
const declined = new Set<string>();

/** « ven. 8 janvier 09:00 » */
export function useExamWhen() {
  const { t } = useI18n();
  const day = new Intl.DateTimeFormat(t.locale, { weekday: 'short', day: 'numeric', month: 'long' });
  return (x: { date: string; time: string }) => `${day.format(new Date(`${x.date}T12:00:00`))}${x.time ? ` ${x.time}` : ''}`;
}

/** Another date than the course's, or several: only the student knows theirs. */
export function ExamDateOffers({ matches, courses, busy, onTake }: {
  matches: ExamDateReview['matches'];
  courses: DatedCourse[];
  busy?: boolean;
  onTake: (id: string, exam: CalendarExam) => void;
}) {
  const { t } = useI18n();
  const when = useExamWhen();
  const [, setDeclined] = useState(0);
  // One line when two readings give a course the same dates
  const offers = [...new Map(matches.map((m) => {
    const course = courses.find((c) => c.id === m.id)!;
    const key = `${m.id} ${course.date} ${course.time} ${m.dates.map((d) => `${d.date} ${d.time}`).join()}`;
    return [key, { ...m, course, key }] as const;
  })).values()].filter((o) => !declined.has(o.key));

  return (
    <>
      {offers.map(({ key, id, course, dates }) => (
        <div key={key} className="kb-row">
          <span>{course.date ? fmt(t.find.differs, { title: course.title, date: when(course) }) : fmt(t.find.whichDate, { title: course.title })}</span>
          {dates.map((d) => (
            <button key={`${d.date}${d.time}`} type="button" className="tiwi-btn kb-break" disabled={busy} onClick={() => onTake(id, d)}>
              {fmt(t.find.takeDate, { date: when(d) })}{(d.title || d.code) && ` · ${d.title || d.code}`}
            </button>
          ))}
          {course.date && (
            <button type="button" className="kb-link kb-tap" onClick={() => { declined.add(key); setDeclined((n) => n + 1); }}>
              {fmt(t.find.keepDate, { date: when(course) })}
            </button>
          )}
        </div>
      ))}
    </>
  );
}
