import { useMemo, useRef, useState } from 'react';
import { fmt, useI18n } from '../../i18n';
import { useCourseCatalog } from '../../store/courseStore';
import type { StudentProfile } from '../../store/profile';
import { formatLongDate, getTodayDateStr } from '../../utils/scheduleEngine';
import { lighterProfile, setupWeek, type WeekBlock } from '../../utils/setupWeek';
import { weekdays } from './EventForm';
import { duration } from './format';

const KINDS: WeekBlock['kind'][] = ['class', 'study', 'own'];
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

interface StepWeekProps {
  profile: StudentProfile;
  onApply: (profile: StudentProfile) => Promise<boolean>;
}

export function StepWeek({ profile, onApply }: StepWeekProps) {
  const { t, lang } = useI18n();
  const f = t.setup.week;
  const { termConfig } = useCourseCatalog();
  const today = getTodayDateStr();
  const [before, setBefore] = useState<StudentProfile[]>([]);
  const week = useMemo(() => setupWeek(termConfig, today, lang), [termConfig, today, lang]);
  const lighter = useMemo(() => lighterProfile(termConfig, profile, today, lang), [termConfig, profile, today, lang]);
  const names = weekdays(t.locale, 'long');
  const letters = weekdays(t.locale, 'narrow');

  // From the earliest to the latest block, on whole hours.
  const from = Math.floor(Math.min(480, ...week.blocks.map((b) => toMin(b.start))) / 60) * 60;
  const to = Math.ceil(Math.max(1080, ...week.blocks.map((b) => toMin(b.end))) / 60) * 60;
  const place = (b: WeekBlock) => ({ top: `${((toMin(b.start) - from) / (to - from)) * 100}%`, height: `${((toMin(b.end) - toMin(b.start)) / (to - from)) * 100}%` });

  const evenings = week.busyEvenings === 0 ? f.freeEvenings : fmt(week.busyEvenings === 1 ? f.eveningOne : f.eveningMany, { n: week.busyEvenings });
  const sum = [
    week.studyMin ? fmt(f.upTo, { time: duration(week.studyMin) }) : '',
    week.restDays ? fmt(week.restDays === 1 ? f.restOne : f.restMany, { n: week.restDays }) : '',
    evenings,
  ].filter(Boolean).join(', ');

  // Not `disabled` meanwhile, which would take the keyboard focus away.
  const busyRef = useRef(false);
  const make = async (next: StudentProfile, history: StudentProfile[]) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (await onApply(next)) setBefore(history);
    busyRef.current = false;
  };

  return (
    <>
      <p className="kb-setup-lead">{fmt(f.from, { date: formatLongDate(week.monday, t.locale) })}</p>
      <div className="kb-setup-week" aria-hidden="true">
        {names.map((name, i) => (
          <div key={name}>
            <span>{letters[i].toUpperCase()}</span>
            <div>{week.blocks.filter((b) => b.day === i + 1).map((b, k) => <i key={k} data-kind={b.kind} style={place(b)} />)}</div>
          </div>
        ))}
      </div>
      <ul className="kb-setup-spoken">
        {names.map((name, i) => {
          const day = week.blocks.filter((b) => b.day === i + 1).sort((a, b) => a.start.localeCompare(b.start));
          return day.length ? <li key={name}>{name}: {day.map((b) => `${f[b.kind]} ${b.start}–${b.end}`).join(', ')}</li> : null;
        })}
      </ul>
      <div className="kb-setup-key" aria-hidden="true">
        {KINDS.map((kind) => <span key={kind}><i data-kind={kind} />{f[kind]}</span>)}
      </div>
      <p className="kb-setup-sum" role="status">{week.studyMin ? sum : f.none}</p>
      <div className="kb-setup-links">
        {lighter && <button type="button" className="kibo-btn kb-setup-wide" onClick={() => void make(lighter, [...before, profile])}>{f.lighter}</button>}
        {before.length > 0 && <button type="button" className="kb-link kb-tap" onClick={() => void make(before[before.length - 1], before.slice(0, -1))}>{f.before}</button>}
      </div>
    </>
  );
}
