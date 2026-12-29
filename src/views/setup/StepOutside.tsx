import { useState } from 'react';
import { fmt, useI18n } from '../../i18n';
import type { StudentProfile } from '../../store/profile';
import { campusesOf } from '../../utils/timetable';
import { Choice } from './Choice';
import { EventForm, EventList, weekdays } from './EventForm';
import { duration } from './format';
import type { StepProps } from './SetupView';

const MAX_COMMUTE = 240;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const toTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function Commute({ name, value, onChange }: { name: string; value: number; onChange: (min: number) => void }) {
  const { t } = useI18n();
  const f = t.setup.outside;
  return (
    <div className="kb-setup-line">
      <strong>{name}</strong>
      <div className="kb-setup-stepper">
        <button type="button" aria-label={fmt(f.less, { name })} disabled={value <= 0} onClick={() => onChange(Math.max(0, Math.ceil(value / 5) * 5 - 5))}>−</button>
        <output>{duration(value)}</output>
        <button type="button" aria-label={fmt(f.more, { name })} disabled={value >= MAX_COMMUTE} onClick={() => onChange(Math.min(MAX_COMMUTE, Math.floor(value / 5) * 5 + 5))}>+</button>
      </div>
    </div>
  );
}

export function StepOutside({ draft, onProfile }: StepProps) {
  const { t, lang } = useI18n();
  const f = t.setup.outside;
  const { profile, classes } = draft;
  const [adding, setAdding] = useState(false);
  const campuses = campusesOf(classes);
  const travels = classes.some((e) => e.location !== 'home');
  const long = weekdays(t.locale, 'long');
  const hours = [profile.meals.lunch, profile.meals.dinner].flatMap((m) => (m ? [m[0]] : []));

  const toggleRest = (day: number) =>
    onProfile({ restWeekdays: profile.restWeekdays.includes(day) ? profile.restWeekdays.filter((d) => d !== day) : [...profile.restWeekdays, day].sort() });

  /** The meal keeps its length; no time, no meal. */
  const setMeal = (name: keyof StudentProfile['meals'], start: string) => {
    const old = profile.meals[name];
    const length = old ? toMin(old[1]) - toMin(old[0]) : 60;
    const end = start && toTime(Math.min(toMin(start) + length, 1439));
    onProfile({ meals: { ...profile.meals, [name]: start && end > start ? [start, end] : null } });
  };

  return (
    <>
      {travels && (
        <div className="kb-setup-field" role="group" aria-labelledby="setup-commute">
          <span className="kibo-label" id="setup-commute">{f.commute}</span>
          {campuses.length ? (
            campuses.map((name) => (
              <Commute
                key={name} name={name} value={profile.commuteByCampus[name] ?? profile.commuteMin}
                onChange={(min) => onProfile({ commuteByCampus: { ...profile.commuteByCampus, [name]: min } })}
              />
            ))
          ) : (
            <Commute name={f.everywhere} value={profile.commuteMin} onChange={(commuteMin) => onProfile({ commuteMin })} />
          )}
        </div>
      )}
      <Choice
        label={f.rest} days chosen={profile.restWeekdays} onChoose={toggleRest}
        options={weekdays(t.locale, 'narrow').map((label, i) => ({ value: i + 1, label: label.toUpperCase(), name: long[i] }))}
      />
      <div className="kb-setup-field">
        <span className="kibo-label">{f.busy}</span>
        {profile.regular.length > 0 && <EventList events={profile.regular} onRemove={(e) => onProfile({ regular: profile.regular.filter((r) => r !== e) })} />}
        {adding ? (
          <EventForm
            kind="activity"
            onClose={() => setAdding(false)}
            onAdd={(event) => {
              onProfile({ regular: [...profile.regular, event] });
              setAdding(false);
            }}
          />
        ) : (
          <button type="button" className="kb-link kb-tap" onClick={() => setAdding(true)}>{f.add}</button>
        )}
      </div>
      <details className="kb-setup-meals">
        <summary>{hours.length ? fmt(f.meals, { hours: new Intl.ListFormat(lang).format(hours) }) : f.noMeals}</summary>
        <div className="kb-setup-two">
          {(['lunch', 'dinner'] as const).map((name) => (
            <div className="kibo-field" key={name}>
              <label className="kibo-label" htmlFor={`setup-${name}`}>{f[name]}</label>
              <input id={`setup-${name}`} type="time" className="kibo-input" value={profile.meals[name]?.[0] ?? ''} onChange={(e) => setMeal(name, e.target.value)} />
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
