import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Glyph, StatusIcon } from '../../components/Kibo';
import { fmt, useI18n } from '../../i18n';
import type { BusyEvent } from '../../term.config';

/** Weekday names in the student's language, Monday first. */
export function weekdays(locale: string, style: 'long' | 'narrow'): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' });
  return [4, 5, 6, 7, 8, 9, 10].map((d) => format.format(new Date(Date.UTC(2027, 0, d))));
}

interface EventFormProps {
  kind: 'class' | 'activity';
  onAdd: (event: BusyEvent) => void;
  onClose: () => void;
}

/** A class or an activity that comes back every week. */
export function EventForm({ kind, onAdd, onClose }: EventFormProps) {
  const { t } = useI18n();
  const f = t.setup.event;
  const id = useId();
  const [draft, setDraft] = useState({ title: '', day: 1, start: '18:00', end: '20:00', campus: '', ...(kind === 'class' ? { start: '09:00', end: '11:00' } : {}) });
  const [wrong, setWrong] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus(), []);
  const set = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setWrong(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.title.trim();
    if (!title || !draft.start || !draft.end || draft.end <= draft.start) {
      setWrong(true);
      nameRef.current?.focus();
      return;
    }
    const campus = draft.campus.trim();
    onAdd({ day: draft.day, start: draft.start, end: draft.end, title, location: kind === 'class' ? 'campus' : 'other', ...(campus ? { campus } : {}) });
  };

  return (
    <form className="kibo-card kb-setup-event" onSubmit={submit} noValidate>
      <div className="kibo-field">
        <label className="kibo-label" htmlFor={`${id}-name`}>{f[kind]}</label>
        <input
          ref={nameRef} id={`${id}-name`} type="text" className="kibo-input" maxLength={80} autoComplete="off" value={draft.title}
          placeholder={kind === 'activity' ? f.activityHint : undefined} aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `${id}-wrong` : undefined} onChange={(e) => set({ title: e.target.value })}
        />
      </div>
      <div className="kibo-field">
        <label className="kibo-label" htmlFor={`${id}-day`}>{f.day}</label>
        <select id={`${id}-day`} className="kibo-input" value={draft.day} onChange={(e) => set({ day: Number(e.target.value) })}>
          {weekdays(t.locale, 'long').map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
      </div>
      <div className="kb-setup-two">
        <div className="kibo-field">
          <label className="kibo-label" htmlFor={`${id}-start`}>{f.start}</label>
          <input id={`${id}-start`} type="time" className="kibo-input" value={draft.start} onChange={(e) => set({ start: e.target.value })} />
        </div>
        <div className="kibo-field">
          <label className="kibo-label" htmlFor={`${id}-end`}>{f.end}</label>
          <input id={`${id}-end`} type="time" className="kibo-input" value={draft.end} onChange={(e) => set({ end: e.target.value })} />
        </div>
      </div>
      {kind === 'class' && (
        <div className="kibo-field">
          <label className="kibo-label" htmlFor={`${id}-campus`}>{f.campus}</label>
          <input id={`${id}-campus`} type="text" className="kibo-input" maxLength={40} autoComplete="off" value={draft.campus} onChange={(e) => set({ campus: e.target.value })} />
        </div>
      )}
      {wrong && <p className="kibo-field-error kb-row" id={`${id}-wrong`} role="alert"><StatusIcon name="error" />{f.wrong}</p>}
      <div className="kb-row">
        <button type="submit" className="kibo-btn kibo-btn-primary" data-setup-pending={(draft.title.trim() && !wrong) || undefined}>{f.add}</button>
        <button type="button" className="kibo-btn" onClick={onClose}>{f.cancel}</button>
      </div>
    </form>
  );
}

/** The events of every week, each with a button to take it out. */
export function EventList({ events, onRemove }: { events: BusyEvent[]; onRemove: (event: BusyEvent) => void }) {
  const { t } = useI18n();
  const names = weekdays(t.locale, 'long');
  return (
    <ul className="kb-setup-lines">
      {events.map((e, i) => (
        <li key={`${e.day}-${e.start}-${e.title}-${i}`}>
          <span>
            <strong>{e.title}</strong>
            <span className="kb-caption">
              {fmt(t.setup.event.when, { day: typeof e.day === 'number' ? names[e.day - 1] : e.day, start: e.start, end: e.end })}
              {e.campus ? ` · ${e.campus}` : ''}
            </span>
          </span>
          <button type="button" className="kibo-btn kibo-btn-quiet" aria-label={fmt(t.setup.event.remove, { name: e.title })} onClick={() => onRemove(e)}>
            <Glyph name="delete" />
          </button>
        </li>
      ))}
    </ul>
  );
}
