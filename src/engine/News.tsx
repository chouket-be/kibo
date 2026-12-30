import { useCallback, useEffect, useState } from 'react';
import { fmt, useI18n } from '../i18n';

interface Watch {
  news: { at: number; name: string; course: string; kind: string; where: string }[];
  left: string[];
  waiting: '' | 'quota' | 'error';
  google: { courseId: string; title: string; count: number }[];
}
interface Moment {
  date: string;
  time: string;
}
interface Calendar {
  changes: { id: string; title: string; from: Moment | null; to: Moment | null }[];
  failing: boolean;
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error);
  return data;
}

function usePoll<T>(path: string, every: number): [T | null, () => void] {
  const [data, setData] = useState<T | null>(null);
  const read = useCallback(() => {
    call<T>(path).then(setData).catch(() => {});
  }, [path]);
  useEffect(() => {
    read();
    const timer = window.setInterval(read, every);
    return () => window.clearInterval(timer);
  }, [read, every]);
  return [data, read];
}

/** What arrived in the followed folders and the calendar. Nothing is shown when nothing is new. */
export function News() {
  const { t } = useI18n();
  const [watch, rewatch] = usePoll<Watch>('/api/watch', 10_000);
  const [calendar, recalendar] = usePoll<Calendar>('/api/calendar', 60_000);
  const [opened, setOpened] = useState('');
  const [missed, setMissed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const moment = (m: Moment | null) =>
    m ? `${new Intl.DateTimeFormat(t.locale, { day: 'numeric', month: 'long' }).format(new Date(`${m.date}T12:00:00`))}${m.time ? ` ${m.time}` : ''}` : '?';

  const answer = (id: string, apply: boolean) =>
    run(async () => {
      await call('/api/calendar/change', { id, apply });
      // The dates of the courses come from the engine
      if (apply) window.location.reload();
      recalendar();
    });

  const files = watch && (watch.news.length || watch.left.length || watch.waiting);
  const google = watch?.google ?? [];
  const changes = calendar?.changes ?? [];
  if (!files && !google.length && !changes.length && !calendar?.failing) return null;

  return (
    <section className="kibo-card">
      {changes.map((c) => (
        <div key={c.id} className="kb-row kb-split">
          <span>{c.to ? fmt(t.news.moved, { title: c.title, from: moment(c.from), to: moment(c.to) }) : fmt(t.news.gone, { title: c.title })}</span>
          <span className="kb-row">
            {c.to && (
              <button type="button" className="kibo-btn" disabled={busy} onClick={() => void answer(c.id, true)}>
                {t.news.apply}
              </button>
            )}
            <button type="button" className="kb-link kb-tap" disabled={busy} onClick={() => void answer(c.id, false)}>
              {c.to ? t.news.keep : t.news.seen}
            </button>
          </span>
        </div>
      ))}
      {calendar?.failing && <p className="kb-caption">{t.news.calendarFailing}</p>}
      {watch?.news.map((n) => (
        <div key={`${n.at}-${n.name}`}>
          {n.name}{' '}
          <span className="kb-caption">
            · {n.course} · {n.kind === 'replaced' ? t.news.replaced : t.news.newFile} · {n.where || t.news.pending}
          </span>
        </div>
      ))}
      {watch?.waiting && <p className="kb-caption">{watch.waiting === 'quota' ? t.news.quota : t.news.failed}</p>}
      {watch?.left.map((line) => <p key={line} className="kb-caption">{line}</p>)}
      {/* Google Docs are only shortcuts in the Drive: the student's own session has to fetch them. */}
      {google.map((g) => (
        <div key={g.courseId} className="kb-row kb-split">
          <span>
            {fmt(t.news.google, { title: g.title, n: g.count })}
            {opened === g.courseId && <span className="kb-caption"> {t.news.googleSignIn}</span>}
          </span>
          <button
            type="button"
            className="kibo-btn"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (opened !== g.courseId) {
                  await call('/api/google/open', { courseId: g.courseId });
                  return setOpened(g.courseId);
                }
                setMissed((await call<{ missed: number }>('/api/google/fetch', { courseId: g.courseId })).missed);
                setOpened('');
                rewatch();
              })
            }
          >
            {opened === g.courseId ? t.news.googleFetch : t.news.googleOpen}
          </button>
        </div>
      ))}
      {missed > 0 && <p className="kb-caption">{fmt(t.news.googleMissed, { n: missed })}</p>}
      {error && <div className="kibo-error" role="alert">{error}</div>}
      {watch && watch.news.length > 0 && (
        <div>
          <button type="button" className="kb-link kb-tap" onClick={() => void run(async () => { await call('/api/watch/seen', {}); rewatch(); })}>
            {t.news.seen}
          </button>
        </div>
      )}
    </section>
  );
}
