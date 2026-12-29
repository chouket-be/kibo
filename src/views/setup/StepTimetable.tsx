import { useRef, useState } from 'react';
import { fmt, useI18n } from '../../i18n';
import { formatLongDate, getTodayDateStr } from '../../utils/scheduleEngine';
import { campusesOf, readTimetable, weeklyCount, withoutRooms } from '../../utils/timetable';
import { EventForm, EventList } from './EventForm';
import type { StepProps } from './SetupView';

export function StepTimetable({ draft, onChange, onNext }: StepProps & { onNext: () => void }) {
  const { t, lang } = useI18n();
  const f = t.setup.timetable;
  const { classes, period } = draft;
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<'notIcs' | 'empty' | 'unreadable' | null>(null);
  const [adding, setAdding] = useState(false);
  const count = weeklyCount(classes, period);
  const campuses = campusesOf(classes);
  const names = new Intl.ListFormat(lang).format(campuses);
  const byHand = classes.filter((e) => typeof e.day === 'number');

  const read = async (file: File | undefined) => {
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError('unreadable');
      return;
    }
    const res = readTimetable(text, getTodayDateStr());
    if ('error' in res) setError(res.error === 'empty' ? 'empty' : 'notIcs');
    else {
      setError(null);
      onChange({ classes: withoutRooms(res.classes) });
    }
  };

  return (
    <>
      <p className="kb-setup-lead">{f.lead}</p>
      <button
        type="button"
        className="kb-setup-drop"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void read(e.dataTransfer.files[0]);
        }}
      >
        <strong>{classes.length ? f.change : f.choose}</strong>
        <span>{classes.length ? f.replaces : f.sources}</span>
      </button>
      <input
        ref={fileRef} type="file" accept="text/calendar,.ics" hidden
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {error && <div className="kibo-error" role="alert">{f[error]}</div>}
      <div role="status">
        {classes.length > 0 && !error && (count > 0 ? (
          <div className="kb-setup-found">
            <strong>{fmt(count === 1 ? f.foundOne : f.foundMany, { n: count })}</strong>
            {campuses.length > 0 && <span>{fmt(campuses.length === 1 ? f.campusOne : f.campusMany, { n: campuses.length, names })}</span>}
          </div>
        ) : (
          <div className="kibo-error">
            {fmt(f.outside, { start: formatLongDate(period.start, t.locale), end: formatLongDate(period.end, t.locale) })}
          </div>
        ))}
      </div>
      {byHand.length > 0 && <EventList events={byHand} onRemove={(e) => onChange({ classes: classes.filter((c) => c !== e) })} />}
      {adding ? (
        <EventForm
          kind="class"
          onClose={() => setAdding(false)}
          onAdd={(event) => {
            onChange({ classes: [...classes, event] });
            setError(null);
            setAdding(false);
          }}
        />
      ) : (
        <div className="kb-setup-links">
          <button type="button" className="kb-link kb-tap" onClick={() => setAdding(true)}>{byHand.length ? t.courseForm.addTitle : f.byHand}</button>
          {!classes.length && <button type="button" className="kb-link kb-tap" onClick={onNext}>{f.later}</button>}
        </div>
      )}
    </>
  );
}
