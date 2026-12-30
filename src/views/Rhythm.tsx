import { useState } from 'react';
import { post } from '../engine/api';
import { useAction } from '../engine/useAction';
import { usePoll } from '../engine/usePoll';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { loadProfile, rhythmOf, saveProfile, type StudentProfile } from '../store/profile';

const LENGTHS = [30, 45, 60, 90, 120];
// ISO weekdays, 1 = Monday; 1 February 2027 is one
const WEEK = [1, 2, 3, 4, 5, 6, 7];

/** Hours, sessions and days off; saved as they are changed. */
export function Rhythm() {
  const { t } = useI18n();
  const { termConfig, engine } = useCourseCatalog();
  const [rhythm, setRhythm] = useState(() => loadProfile() ?? rhythmOf(termConfig, Date.now()));
  const change = (patch: Partial<StudentProfile>) => {
    const next = { ...rhythm, ...patch, updatedAt: Date.now() };
    setRhythm(next);
    // Half-typed hours are kept on screen, never saved
    if (next.dayStart && next.dayEnd && next.dayStart < next.dayEnd) saveProfile(next);
  };
  const day = (n: number) => new Intl.DateTimeFormat(t.locale, { weekday: 'short' }).format(new Date(`2027-02-0${n}T12:00:00`));

  return (
    <details className="kibo-disclosure">
      <summary>{t.profile.rhythm}</summary>
      <div className="kb-stack">
        <div className="kb-row">
          <label className="kb-row">
            {t.profile.dayStart}
            <input type="time" className="kibo-input" value={rhythm.dayStart} onChange={(e) => change({ dayStart: e.target.value })} />
          </label>
          <label className="kb-row">
            {t.profile.dayEnd}
            <input type="time" className="kibo-input" value={rhythm.dayEnd} onChange={(e) => change({ dayEnd: e.target.value })} />
          </label>
        </div>
        <label className="kb-row">
          {t.profile.block}
          <select className="kibo-input" aria-label={t.profile.block} value={rhythm.blockMin} onChange={(e) => change({ blockMin: Number(e.target.value) })}>
            {[...new Set([...LENGTHS, rhythm.blockMin])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{fmt(t.profile.minutes, { n })}</option>)}
          </select>
        </label>
        <fieldset className="kb-row">
          <legend>{t.profile.rest}</legend>
          {WEEK.map((n) => (
            <label key={n} className="kb-row kb-tight">
              <input
                type="checkbox"
                checked={rhythm.restWeekdays.includes(n)}
                onChange={(e) => change({ restWeekdays: e.target.checked ? [...rhythm.restWeekdays, n] : rhythm.restWeekdays.filter((d) => d !== n) })}
              />
              {day(n)}
            </label>
          ))}
        </fieldset>
        {engine.present && <Difficulty />}
      </div>
    </details>
  );
}

function Difficulty() {
  const { t } = useI18n();
  const [app, reread] = usePoll<{ settings: { difficulty?: 'easier' | 'harder' } }>('/api/app', 10_000);
  const action = useAction();
  return (
    <label className="kb-row">
      {t.profile.difficulty}
      <select
        className="kibo-input"
        aria-label={t.profile.difficulty}
        disabled={!app || action.busy}
        value={app?.settings.difficulty ?? 'auto'}
        onChange={(e) => void action.run(async () => { await post('/api/settings', { difficulty: e.target.value }); reread(); })}
      >
        {(['auto', 'easier', 'harder'] as const).map((level) => <option key={level} value={level}>{t.profile.levels[level]}</option>)}
      </select>
      {action.error && <span className="kibo-error" role="alert">{action.error}</span>}
    </label>
  );
}
