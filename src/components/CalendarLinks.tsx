import { useState, type FormEvent } from 'react';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useLinkReader } from '../store/useCalendarLinks';
import { ConfirmDialog } from './ConfirmDialog';
import { Glyph, StatusIcon } from './Tiwi';
import { ServiceLogo } from './ServiceLogo';

/** Calendars followed by link: add, refresh, remove. A link is never shown again once added. */
export function CalendarLinks({ commuteMin }: { commuteMin: number | null }) {
  const { t } = useI18n();
  const c = t.calendars;
  const { calendars, termConfig, editCatalog } = useCourseCatalog();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askReplace, setAskReplace] = useState(false);
  const [toRemove, setToRemove] = useState<{ id: string; name: string } | null>(null);

  // The form shows while the answer is on its way, so that it does not jump in under the pointer.
  const readable = useLinkReader(calendars.canRead, true);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (commuteMin === null) return;
    const first = calendars.links.length === 0;
    setAdding(true);
    setError(null);
    const failure = await calendars.add({ url, name, commuteMin });
    setAdding(false);
    if (failure) {
      setError(c.failures[failure]);
      return;
    }
    setUrl('');
    setName('');
    if (first && termConfig.personalSchedule?.busyEvents.length) setAskReplace(true);
  };

  const replaceFixed = async () => {
    setAskReplace(false);
    const res = await editCatalog(({ term, ...rest }) => ({
      ...rest,
      term: { ...term, ...(term.personalSchedule ? { personalSchedule: { ...term.personalSchedule, busyEvents: [] } } : {}) },
    }));
    if (!res.ok) setError(res.errors.join(' '));
  };

  return (
    <section className="tiwi-card">
      <h2 className="kb-heading kb-row">
        <Glyph name="planning" />
        <span>{c.title}</span>
      </h2>
      {!readable ? (
        <p className="tiwi-page-lead">{c.failures.unavailable}</p>
      ) : (
      <>
      <p className="tiwi-page-lead">{c.lead}</p>
      <div className="tiwi-service-strip kb-caption">
        <span className="tiwi-service-tag">
          <ServiceLogo name="googlecalendar" />
          <span>Google Calendar</span>
        </span>
      </div>
      <form className="kb-stack" onSubmit={(e) => void add(e)}>
        <label className="tiwi-field">
          <span className="tiwi-label">{c.link}</span>
          <input type="text" className="tiwi-input" inputMode="url" autoComplete="off" spellCheck={false} required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="tiwi-field">
          <span className="tiwi-label">{c.name}</span>
          <input type="text" className="tiwi-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div>
          <button type="submit" className="tiwi-btn tiwi-btn-primary" disabled={adding || !url.trim() || commuteMin === null}>
            <Glyph name="plus" />
            <span>{adding ? c.reading : c.add}</span>
          </button>
        </div>
      </form>
      {error && (
        <div className="tiwi-error" role="alert">
          <span className="kb-row">
            <StatusIcon name="error" />
            {error}
          </span>
        </div>
      )}
      </>
      )}
      {calendars.links.length > 0 && (
        <ul className="tiwi-course-list kb-calendars" aria-live="polite">
          {calendars.links.map((link) => {
            const busy = calendars.busy.has(link.id);
            const date = link.updatedAt ? new Date(link.updatedAt).toLocaleString(t.locale, { dateStyle: 'medium', timeStyle: 'short' }) : '–';
            return (
              <li key={link.id}>
                <div className="kb-entry">
                  <strong>{link.name}</strong>
                  <span className="kb-caption">{busy ? c.reading : fmt(c.state, { count: link.events.length, date })}</span>
                  {link.failure && !busy && (
                    <span className="tiwi-chip tiwi-chip-err tiwi-chip-wrap">
                      <StatusIcon name="revisit" />
                      {fmt(c.stale, { reason: c.failures[link.failure] })}
                    </span>
                  )}
                </div>
                <div className="kb-row">
                  <button type="button" className="tiwi-btn" disabled={busy} aria-label={fmt(c.refreshNamed, { name: link.name })} onClick={() => void calendars.refresh(link.id)}>
                    <Glyph name="refresh" />
                    <span>{c.refresh}</span>
                  </button>
                  <button type="button" className="tiwi-btn tiwi-btn-danger" aria-label={fmt(c.removeNamed, { name: link.name })} onClick={() => setToRemove(link)}>
                    <Glyph name="delete" />
                    <span>{c.remove}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {toRemove && (
        <ConfirmDialog title={fmt(c.removeTitle, { name: toRemove.name })} confirmLabel={c.remove} onCancel={() => setToRemove(null)} onConfirm={() => {
          setToRemove(null);
          calendars.remove(toRemove.id);
        }}>
          <p>{c.removeBody}</p>
        </ConfirmDialog>
      )}
      {askReplace && (
        <ConfirmDialog title={c.replaceTitle} confirmLabel={c.replace} cancelLabel={c.keep} onCancel={() => setAskReplace(false)} onConfirm={() => void replaceFixed()}>
          <p>{fmt(c.replaceBody, { count: termConfig.personalSchedule?.busyEvents.length ?? 0 })}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
