import { useState } from 'react';
import { Glyph } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog, type CourseCatalogValue } from '../store/courseStore';
import { post } from './api';
import { GoogleDocuments } from './GoogleDocuments';
import { CoverageDetails, WritingFailures } from './PreparationDetails';
import type { Preparing, Watching } from './setup';
import { usePoll } from './usePoll';

interface Moment {
  date: string;
  time: string;
}
interface Calendar {
  changes: { id: string; title: string; from: Moment | null; to: Moment | null }[];
  failing: boolean;
}

export function currentWritingFailures(errors: Preparing['errors'], getChapter: CourseCatalogValue['getChapter']) {
  return errors.filter(({ courseId, chapterId }) => !chapterId || !getChapter(courseId, chapterId)?.handWritten);
}

/** Updates from followed folders, Google, the calendar, and chapter preparation. */
export function News() {
  const { t } = useI18n();
  const { engine, getChapter } = useCourseCatalog();
  const [watch, rewatch] = usePoll<Watching>('/api/watch', 10_000);
  const [calendar, recalendar] = usePoll<Calendar>('/api/calendar', 60_000);
  const [prepare, reprepare] = usePoll<Preparing>('/api/prepare', 10_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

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
      await post('/api/calendar/change', { id, apply });
      // The dates of the courses come from the engine
      if (apply) window.location.reload();
      recalendar();
    });

  const waiting = engine.connected && watch?.waiting;
  const files = watch && (watch.news.length || watch.left.length || waiting);
  const google = watch?.google ?? [];
  const changes = calendar?.changes ?? [];
  // The chapters written behind, once the setup page is left
  const paused = engine.connected && prepare?.running && prepare.pausedUntil;
  const warnings = prepare?.warnings ?? [];
  const failures = engine.connected && prepare ? currentWritingFailures(prepare.errors, getChapter) : [];
  const incomplete = prepare?.coverage?.filter((row) => row.coverage && (row.coverage.warnings.length || row.coverage.files.some((f) => f.status !== 'sent'))) ?? [];
  const checking = !!watch?.web?.checking;
  const signedOut = watch?.web?.signedOut ?? [];
  // `total` counts planned chapters, and only an assistant plans them: without one ever, nothing is said
  const lost = !engine.connected && !!prepare?.total
    && (prepare.done < prepare.total || !!watch?.waiting || currentWritingFailures(prepare.errors, getChapter).length > 0);
  if (!lost && !files && !google.length && !changes.length && !calendar?.failing && !paused && !warnings.length && !failures.length && !incomplete.length && !checking && !signedOut.length) return null;

  return (
    <section className="tiwi-card">
      {changes.map((c) => (
        <div key={c.id} className="kb-row kb-split">
          <span>{c.to ? fmt(t.news.moved, { title: c.title, from: moment(c.from), to: moment(c.to) }) : fmt(t.news.gone, { title: c.title })}</span>
          <span className="kb-row">
            {c.to && (
              <button type="button" className="tiwi-btn" disabled={busy} onClick={() => void answer(c.id, true)}>
                {t.news.apply}
              </button>
            )}
            <button type="button" className="kb-link kb-tap" disabled={busy} onClick={() => void answer(c.id, false)}>
              {c.to ? t.news.keep : t.news.seen}
            </button>
          </span>
        </div>
      ))}
      {paused && (
        <div className="kb-row kb-split">
          <span>{t.start.limit}</span>
          <button type="button" className="tiwi-btn" disabled={busy} onClick={() => void run(async () => { await post('/api/prepare/retry', {}); reprepare(); })}>
            <Glyph name="refresh" />
            <span>{t.start.retry}</span>
          </button>
        </div>
      )}
      {lost && <a className="kb-link kb-tap" href="#/profile">{t.news.assistantLost}</a>}
      <WritingFailures errors={failures} running={!!prepare?.running} reread={reprepare} />
      <CoverageDetails rows={incomplete} />
      {warnings.map((line) => <p key={line} className="kb-caption">{line}</p>)}
      {calendar?.failing && <p className="kb-caption">{t.news.calendarFailing}</p>}
      {checking && <p className="kb-caption" role="status">{t.update.checking}</p>}
      {signedOut.map((s) => <div key={s.courseId}>{fmt(t.update.signedOut, { course: s.course })}</div>)}
      {signedOut.length > 0 && (
        <div className="kb-row">
          <button type="button" className="tiwi-btn" disabled={busy || checking} onClick={() => void run(async () => { await post('/api/scan/open', { courses: signedOut.map(({ courseId, link }) => ({ courseId, link })) }); setSigningIn(true); })}>
            {t.update.reconnect}
          </button>
          {signingIn && (
            <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={busy} onClick={() => void run(async () => { await post('/api/web/signed', {}); setSigningIn(false); rewatch(); })}>
              {t.setup.signedIn}
            </button>
          )}
        </div>
      )}
      {watch?.news.map((n) => (
        <div key={`${n.at}-${n.name}`}>
          {n.name}{' '}
          <span className="kb-caption">
            · {n.course} · {n.kind === 'replaced' ? t.news.replaced : t.news.newFile} · {n.where || t.news.pending}
          </span>
        </div>
      ))}
      {waiting && <p className="kb-caption">{waiting === 'quota' ? t.news.quota : t.news.failed}</p>}
      {watch?.left.map((line) => <p key={line} className="kb-caption">{line}</p>)}
      <GoogleDocuments courses={google} reread={rewatch} />
      {error && <div className="tiwi-error" role="alert">{error}</div>}
      {watch && watch.news.length > 0 && (
        <div>
          <button type="button" className="kb-link kb-tap" onClick={() => void run(async () => { await post('/api/watch/seen', {}); rewatch(); })}>
            {t.news.seen}
          </button>
        </div>
      )}
    </section>
  );
}
