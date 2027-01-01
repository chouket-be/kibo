import { useState } from 'react';
import { ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { post } from './api';
import type { Watching } from './setup';
import { useAction } from './useAction';

/** Google Docs are shortcuts: fetching still uses the student's own signed-in window. */
export function GoogleDocuments({ courses, reread }: { courses: Watching['google']; reread: () => void }) {
  const { t } = useI18n();
  const action = useAction();
  const [opened, setOpened] = useState<{ courseId: string; refresh: boolean } | null>(null);
  const [missed, setMissed] = useState(0);

  const open = (courseId: string, refresh: boolean) => action.run(async () => {
    await post('/api/google/open', { courseId, refresh });
    setMissed(0);
    setOpened({ courseId, refresh });
  });

  return (
    <>
      {courses.map((course) => (
        <div key={course.courseId} className="kb-row kb-split">
          <div className="kb-row">
            <ServiceLogo name="drive" />
            <div>
              {course.count ? fmt(t.news.google, { title: course.title, n: course.count }) : fmt(t.news.googleWatched, { title: course.title })}
              {course.lastFetchedAt && (
                <div className="kb-caption">
                  <time dateTime={course.lastFetchedAt}>{fmt(t.news.googleLastFetched, { date: new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(course.lastFetchedAt)) })}</time>
                </div>
              )}
              {opened?.courseId === course.courseId && <small className="kb-caption"> {t.news.googleSignIn}</small>}
            </div>
          </div>
          {opened?.courseId === course.courseId ? (
            <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void action.run(async () => {
              const result = await post<{ missed: number }>('/api/google/fetch', opened);
              setMissed(result.missed);
              setOpened(null);
              reread();
            })}>
              {t.news.googleFetch}
            </button>
          ) : (
            <div className="kb-row">
              {course.count > 0 && <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void open(course.courseId, false)}>{t.news.googleOpen}</button>}
              <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void open(course.courseId, true)}>{t.news.googleRefresh}</button>
            </div>
          )}
        </div>
      ))}
      {missed > 0 && <p className="kb-caption" role="status">{fmt(t.news.googleMissed, { n: missed })}</p>}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </>
  );
}
