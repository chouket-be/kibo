import { useEffect, useId, useState } from 'react';
import { Glyph } from '../components/Tiwi';
import { TiwiMark } from '../components/TiwiMark';
import { ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { type Google, GoogleDrive } from '../engine/GoogleDrive';
import { GoogleDocuments } from '../engine/GoogleDocuments';
import { Agent } from '../engine/Agent';
import { post } from '../engine/api';
import { engineChanged } from '../engine/client';
import { Find } from '../engine/Find';
import { type AppState, type ExamSetup, newCourse, startScreenOf, type StartScreen, type Watching } from '../engine/setup';
import { useAction } from '../engine/useAction';
import { usePoll } from '../engine/usePoll';
import { writeExams } from '../engine/write';
import { useCourseCatalog } from '../store/courseStore';
import { routeToHash } from '../utils/router';
import { getTodayDateStr } from '../utils/scheduleEngine';
import { Documents, Remove } from './CourseSetupView';

interface Checks { disk: boolean; internet: boolean; chrome: boolean }
type StartApp = AppState & { settings: { agent?: string } };

/** The first setup of the desktop app, in three screens: the assistant, the courses, the preparation. */
export function StartView() {
  const { t } = useI18n();
  const { engine } = useCourseCatalog();
  const [app, reread] = usePoll<StartApp>('/api/app', 2000);
  // Kept here once chosen, so that a slow read does not bring the last screen back
  const [chosen, setChosen] = useState<StartScreen | null>(null);
  const action = useAction();
  const startHint = useId();
  // Which courses have documents: without any, nothing can be prepared
  const [filled, setFilled] = useState<Record<string, boolean>>({});
  const agent = app && (app.settings.agent ?? 'gemini');
  useEffect(() => {
    if (agent && agent !== engine.assistant) engineChanged();
  }, [agent, engine.assistant]);
  if (!app) return <p className="tiwi-empty" role="status">{t.app.opening}</p>;
  const connected = engine.connected && engine.assistant === agent;
  const screen = chosen ?? startScreenOf(app.settings.step);
  const named = app.settings.exams.filter((e) => e.title.trim());
  const missing = named.flatMap((e) => {
    const needs = [!e.date && t.start.missingDate, !filled[e.id] && !e.folders.length && t.start.missingDocuments].filter(Boolean);
    return needs.length ? [{ id: e.id, title: e.title, needs: needs.join(' · ') }] : [];
  });
  const ready = connected && named.length > 0 && missing.length === 0;
  const preparingTitle = app.prepare.running ? t.start.preparing : app.prepare.errors.length ? t.setup.preparationFailed : t.start.preparation;
  const go = (next: StartScreen) =>
    void action.run(async () => {
      if (next === 'done') {
        if (!connected) return;
        await post('/api/start', {});
      } else {
        await post('/api/settings', { step: next });
      }
      setChosen(next);
      reread();
    });

  return (
    <div className="kb-stack">
      <div className="tiwi-brand-bar">
        <TiwiMark height={26} label="" />
        <span className="tiwi-wordmark">Tiwi</span>
      </div>
      <h1 className="kb-heading">{screen === 'agent' ? t.start.assistant : screen === 'done' && connected ? preparingTitle : t.nav.courses}</h1>
      {screen === 'agent' && (
        <>
          <div><a className="kb-link kb-tap" href="#/">{t.start.noExam}</a></div>
          <Computer />
          <Agent onReady={() => go('courses')} />
          <OtherComputer />
          <a className="kb-link kb-tap" href="https://tiwi.chouket.be/confidentialite.html" target="_blank" rel="noreferrer">{t.about.privacy}</a>
        </>
      )}
      {screen === 'courses' && (
        <>
          <Courses app={app} onWritten={reread} onFilled={(id, has) => setFilled((now) => (now[id] === has ? now : { ...now, [id]: has }))} />
          <Find />
          {!ready && (
            <ul id={startHint} className="kb-caption">
              {!connected && <li>{t.start.missingAssistant}</li>}
              {!named.length && <li>{t.start.missingCourse}</li>}
              {missing.map(({ id, title, needs }) => <li key={id}>{title} : {needs}</li>)}
            </ul>
          )}
          <div className="kb-row kb-split">
            <button type="button" className="kb-link kb-tap" onClick={() => go('agent')}>
              <Glyph name="back" />
              <span>{t.start.back}</span>
            </button>
            <button
              type="button"
              className="tiwi-btn tiwi-btn-primary"
              disabled={action.busy || !ready}
              aria-describedby={ready ? undefined : startHint}
              onClick={() => go('done')}
            >
              {t.start.start}
            </button>
          </div>
        </>
      )}
      {screen === 'done' && (
        <>
          <Prepare app={app} connected={connected} />
          {!connected && (
            <button type="button" className="kb-link kb-tap" onClick={() => go('agent')} disabled={action.busy}>
              <Glyph name="back" />
              <span>{t.start.assistant}</span>
            </button>
          )}
        </>
      )}
      {screen !== 'agent' && <a className="kb-link kb-tap" href="#/">{t.start.noExam}</a>}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </div>
  );
}

/** Said only when something is in the way. */
function Computer() {
  const { t } = useI18n();
  const [c] = usePoll<Checks>('/api/checks', 5000);
  if (!c || (c.internet && c.disk && c.chrome)) return null;
  return (
    <ul className="tiwi-error" role="alert">
      {!c.internet && <li>{t.start.internet}</li>}
      {!c.disk && <li>{t.start.disk}</li>}
      {!c.chrome && <li><a href="https://www.google.com/chrome/" target="_blank" rel="noreferrer">{t.start.chrome}</a></li>}
    </ul>
  );
}

/** A session saved in the Drive by another of the student's computers. */
function OtherComputer() {
  const { t } = useI18n();
  const [drive, reread] = usePoll<{ detected: string | null; connected: string | null; google: Google | null }>('/api/drive', 3000);
  const [found] = usePoll<{ session: { courses: string[] } | null }>('/api/drive/session', 5000);
  const action = useAction();
  if (!drive?.detected && !drive?.connected && !drive?.google) return null;
  return (
    <details className="tiwi-disclosure">
      <summary>{t.start.otherComputer}</summary>
      <div className="kb-stack kb-tight">
        {!drive.connected && drive.google && <GoogleDrive google={drive.google} onAsked={reread} />}
        {!drive.connected && drive.detected && (
          <div>
            <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void action.run(async () => { await post('/api/settings', { drive: true }); reread(); })}>
              <ServiceLogo name="drive" />
              <span>{t.start.useDrive}</span>
            </button>
          </div>
        )}
        {drive.connected && found?.session && (
          <>
            <p>{found.session.courses.join(', ')}</p>
            <div>
              <button
                type="button"
                className="tiwi-btn tiwi-btn-primary"
                disabled={action.busy}
                onClick={() => void action.run(async () => { await post('/api/drive/restore', {}); window.location.hash = '#/'; window.location.reload(); })}
              >
                {t.start.resume}
              </button>
            </div>
          </>
        )}
        {drive.connected && found && !found.session && <p className="kb-caption">{t.start.noSession}</p>}
        {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
      </div>
    </details>
  );
}

/** The student's courses: a name and a date are enough to start, documents go on the course page. */
function Courses({ app, onWritten, onFilled }: { app: AppState; onWritten: () => void; onFilled: (id: string, has: boolean) => void }) {
  const { t, lang } = useI18n();
  const action = useAction();
  const [title, setTitle] = useState('');
  const save = (change: Parameters<typeof writeExams>[0]) => void action.run(async () => { await writeExams(change); onWritten(); });

  return (
    <section className="kb-stack kb-tight">
      {app.settings.exams.filter((e) => e.title.trim()).map((e) => (
        <Course
          key={e.id}
          exam={e}
          only={app.settings.exams.length === 1}
          onFilled={onFilled}
          onDate={(date) => save((all) => all.map((x) => (x.id === e.id ? { ...x, date } : x)))}
          onRemove={() => save((all) => all.filter((x) => x.id !== e.id))}
        />
      ))}
      <form
        className="kb-row"
        onSubmit={(event) => {
          event.preventDefault();
          save((all) => [...all, { ...newCourse(lang), title: title.trim() }]);
          setTitle('');
        }}
      >
        <input className="tiwi-input kb-grow" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.start.courseName} aria-label={t.start.courseName} />
        <button type="submit" className="tiwi-btn" disabled={action.busy}>
          <Glyph name="plus" />
          <span>{t.hub.addCourse}</span>
        </button>
      </form>
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </section>
  );
}

function Course({ exam, only, onDate, onFilled, onRemove }: { exam: ExamSetup; only: boolean; onDate: (date: string) => void; onFilled: (id: string, has: boolean) => void; onRemove: () => void }) {
  const { t } = useI18n();
  const [list] = usePoll<{ files: unknown[] }>(`/api/sources?course=${exam.id}`, 3000);
  const [dateError, setDateError] = useState(false);
  const dateErrorId = useId();
  const count = list?.files.length ?? 0;
  useEffect(() => {
    onFilled(exam.id, count > 0);
  }, [count]);

  return (
    <div className="tiwi-card kb-stack kb-tight">
      <div className="kb-row kb-split">
        <strong>{exam.title}</strong>
        <input
          className="tiwi-input" type="date" value={exam.date} aria-label={`${exam.title} · ${t.start.examDate}`}
          aria-invalid={dateError || undefined} aria-describedby={dateError ? dateErrorId : undefined}
          onChange={(e) => {
            const date = e.target.value;
            const past = !!date && date !== exam.date && date < getTodayDateStr();
            setDateError(past);
            if (!past) onDate(date);
          }}
        />
      </div>
      {dateError && <p className="tiwi-field-error" id={dateErrorId} role="alert">{t.courseForm.datePast}</p>}
      <details className="tiwi-disclosure" open={!count && !exam.folders.length}>
        <summary>{t.setup.documents}{count > 0 && ` · ${count}`}</summary>
        <Documents exam={exam} />
      </details>
      <Remove title={exam.title} only={only} onRemove={onRemove} />
    </div>
  );
}

function Prepare({ app, connected }: { app: AppState; connected: boolean }) {
  const { t } = useI18n();
  const action = useAction();
  const [watch, rewatch] = usePoll<Watching>('/api/watch', 10_000);
  const s = app.prepare;
  const ready = s.done > 0;
  // The first chapter is enough to start: the others are written behind
  useEffect(() => {
    if (!ready) return;
    engineChanged();
    window.location.hash = '#/';
  }, [ready]);

  if (!connected) return <GoogleDocuments courses={watch?.google ?? []} reread={rewatch} />;

  return (
    <div className="kb-stack" role="status">
      {s.running && !s.pausedUntil && <p>{t.start.wait}</p>}
      {!s.running && !ready && <p>{t.start.noChapterReady}</p>}
      {s.total > 0 && <p><strong>{fmt(t.start.chapters, { done: s.done, total: s.total })}</strong></p>}
      {s.running && s.pausedUntil && (
        <div className="kb-row">
          <span>{t.start.limit}</span>
          <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void action.run(() => post('/api/prepare/retry', {}))}>
            <Glyph name="refresh" />
            <span>{t.start.retry}</span>
          </button>
        </div>
      )}
      {s.running && !s.pausedUntil && <p className="kb-caption">{s.doing}</p>}
      {s.errors.map((e) => (
        <div key={`${e.courseId}:${e.chapterId ?? e.title}`} className="tiwi-error">
          <div>{e.title} : {e.message}</div>
          {e.courseId && (
            <a className="kb-link kb-tap" href={routeToHash({ name: 'course-setup', setupId: e.courseId })} aria-label={`${e.title} · ${t.setup.manage}`}>{t.setup.manage}</a>
          )}
        </div>
      ))}
      <GoogleDocuments courses={watch?.google ?? []} reread={rewatch} />
      {!s.running && !ready && (
        <div>
          <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void action.run(() => post('/api/prepare', {}))}>
            <Glyph name="refresh" />
            <span>{t.start.retry}</span>
          </button>
        </div>
      )}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </div>
  );
}
