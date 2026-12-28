import { useState, type FormEvent } from 'react';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { ConfirmDialog } from './ConfirmDialog';
import { StatusIcon } from './Kibo';

/** Calendars followed by link: add, refresh, remove. A link is never shown again once added. */
export function CalendarLinks({ commuteMin }: { commuteMin: number }) {
  const { t } = useI18n();
  const c = t.calendars;
  const { calendars, termConfig, editCatalog } = useCourseCatalog();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askReplace, setAskReplace] = useState(false);

  const add = async (e: FormEvent) => {
    e.preventDefault();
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
    <section className="kb-card">
      <h2 className="kb-heading">{c.title}</h2>
      <p className="kb-lead">{c.lead}</p>
      <form className="kb-stack" onSubmit={(e) => void add(e)}>
        <label className="kb-field">
          <span>{c.link}</span>
          <input type="text" className="kb-input" inputMode="url" autoComplete="off" spellCheck={false} required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="kb-field">
          <span>{c.name}</span>
          <input type="text" className="kb-input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div>
          <button type="submit" className="kb-btn" disabled={adding || !url.trim()}>
            {adding ? c.reading : c.add}
          </button>
        </div>
      </form>
      {error && (
        <div className="kibo-error" role="alert">
          <span className="kb-row">
            <StatusIcon name="error" />
            {error}
          </span>
        </div>
      )}
      {calendars.links.length > 0 && (
        <ul className="kibo-course-list kb-calendars" aria-live="polite">
          {calendars.links.map((link) => {
            const busy = calendars.busy.has(link.id);
            const date = link.updatedAt ? new Date(link.updatedAt).toLocaleString(t.locale, { dateStyle: 'medium', timeStyle: 'short' }) : '–';
            return (
              <li key={link.id}>
                <div className="kb-entry">
                  <strong>{link.name}</strong>
                  <span className="kb-caption">{busy ? c.reading : fmt(c.state, { count: link.events.length, date })}</span>
                  {link.failure && !busy && (
                    <span className="kb-error">
                      <StatusIcon name="revisit" />
                      {fmt(c.stale, { reason: c.failures[link.failure] })}
                    </span>
                  )}
                </div>
                <div className="kb-row">
                  <button type="button" className="kb-btn kb-btn-second" disabled={busy} aria-label={fmt(c.refreshNamed, { name: link.name })} onClick={() => void calendars.refresh(link.id)}>
                    {c.refresh}
                  </button>
                  <button type="button" className="kb-btn kb-btn-second" aria-label={fmt(c.removeNamed, { name: link.name })} onClick={() => calendars.remove(link.id)}>
                    {c.remove}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {askReplace && (
        <ConfirmDialog title={c.replaceTitle} confirmLabel={c.replace} cancelLabel={c.keep} onCancel={() => setAskReplace(false)} onConfirm={() => void replaceFixed()}>
          <p>{fmt(c.replaceBody, { count: termConfig.personalSchedule?.busyEvents.length ?? 0 })}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
