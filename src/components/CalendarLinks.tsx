import { useState, type CSSProperties, type FormEvent } from 'react';
import { CalendarPlus, RotateCcw, Trash2 } from 'lucide-react';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { ConfirmDialog } from './ConfirmDialog';

const FIELD: CSSProperties = {
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid var(--border-strong)',
  background: 'var(--bg-canvas)',
  color: 'var(--ink-primary)',
};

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
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>{c.title}</h2>
      <p className="muted" style={{ fontSize: '0.9rem' }}>{c.lead}</p>
      <form onSubmit={(e) => void add(e)} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ display: 'grid', gap: 4, flex: '3 1 240px', fontSize: '0.86rem' }}>
          <span className="muted">{c.link}</span>
          <input type="text" inputMode="url" autoComplete="off" spellCheck={false} required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} style={FIELD} />
        </label>
        <label style={{ display: 'grid', gap: 4, flex: '1 1 140px', fontSize: '0.86rem' }}>
          <span className="muted">{c.name}</span>
          <input type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} style={FIELD} />
        </label>
        <button type="submit" className="btn btn-primary btn-sm" disabled={adding || !url.trim()}>
          <CalendarPlus size={14} aria-hidden="true" /> {adding ? c.reading : c.add}
        </button>
      </form>
      {error && (
        <div className="callout callout-warn" role="alert" style={{ marginTop: 14 }}>
          <div className="callout-body">{error}</div>
        </div>
      )}
      {calendars.links.length > 0 && (
        <ul aria-live="polite" style={{ listStyle: 'none', margin: '14px 0 0', padding: 0 }}>
          {calendars.links.map((link) => {
            const busy = calendars.busy.has(link.id);
            const date = link.updatedAt ? new Date(link.updatedAt).toLocaleString(t.locale, { dateStyle: 'medium', timeStyle: 'short' }) : '–';
            return (
              <li key={link.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                <div style={{ flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>
                  <strong>{link.name}</strong>
                  <div className="muted" style={{ fontSize: '0.84rem' }}>
                    {busy ? c.reading : fmt(c.state, { count: link.events.length, date })}
                  </div>
                  {link.failure && !busy && <div style={{ fontSize: '0.84rem' }}>{fmt(c.stale, { reason: c.failures[link.failure] })}</div>}
                </div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} aria-label={fmt(c.refreshNamed, { name: link.name })} onClick={() => void calendars.refresh(link.id)}>
                  <RotateCcw size={14} aria-hidden="true" /> {c.refresh}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" aria-label={fmt(c.removeNamed, { name: link.name })} onClick={() => calendars.remove(link.id)}>
                  <Trash2 size={14} aria-hidden="true" /> {c.remove}
                </button>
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
