import { useEffect, useRef, useState } from 'react';
import type { CalendarExam } from '../../sprint/src/types/setup';
import { fmt, useI18n } from '../i18n';
import type { DatedCourse, ExamDateReview } from '../utils/examDateReview';

const KEPT = 'tiwi:kept-dates';
/** Dates the student chose not to take, kept on this device. */
const declined = new Set<string>();
try {
  for (const key of JSON.parse(localStorage.getItem(KEPT) ?? '[]') as string[]) declined.add(key);
} catch { /* Unreadable or no storage: the offer is simply made again. */ }
function decline(key: string) {
  declined.add(key);
  try {
    localStorage.setItem(KEPT, JSON.stringify([...declined]));
  } catch { /* Full or no storage: kept while the window is open. */ }
}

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
  // On a phone the question appears below the fold, and an import would look like it did nothing
  const first = useRef<HTMLDivElement>(null);
  const asked = offers.length > 0;
  useEffect(() => {
    if (asked) first.current?.scrollIntoView({ block: 'nearest' });
  }, [asked]);

  return (
    <>
      {offers.map(({ key, id, course, dates }, i) => (
        <div key={key} ref={i ? undefined : first} className="kb-row">
          <span>{course.date ? fmt(t.find.differs, { title: course.title, date: when(course) }) : fmt(t.find.whichDate, { title: course.title })}</span>
          {dates.map((d) => (
            <button key={`${d.date}${d.time}`} type="button" className="tiwi-btn" disabled={busy} onClick={() => onTake(id, d)}>
              {fmt(t.find.takeDate, { date: when(d) })}
            </button>
          ))}
          {course.date && (
            <button type="button" className="kb-link kb-tap" onClick={() => { decline(key); setDeclined((n) => n + 1); }}>
              {fmt(t.find.keepDate, { date: when(course) })}
            </button>
          )}
        </div>
      ))}
    </>
  );
}
