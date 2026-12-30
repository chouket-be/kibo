import { getCourse } from '../data';
import type { ScheduleBlock } from '../types/schedule';
import type { GuideStep, StepId } from './steps';

const BUTTON: Record<StepId, string> = {
  summary: 'Lire le résumé', exercises: 'Faire l’exercice', cards: 'Revoir les cartes', recall: 'L’expliquer', quiz: 'Faire le quiz', oral: 'Commencer l’oral',
};

export const short = (b: ScheduleBlock) => `${getCourse(b.courseId!)?.code} ${Number(b.chapterId!.slice(2))}`;

/** The day in one quiet line. A session that did not happen just fades. */
export function Timeline({ blocks, on, checkedIn, onPick, onCheckIn }: {
  blocks: ScheduleBlock[]; on?: string; checkedIn: boolean; onPick: (b: ScheduleBlock) => void; onCheckIn: () => void;
}) {
  return (
    <nav className="timeline" aria-label="Aujourd’hui">
      {blocks.map((b) => (
        <button key={b.id} type="button" title={`${short(b)} · ${b.title}`} className={`${b.id === on ? 'on' : ''} ${b.done ? 'done' : b.missed ? 'missed' : ''}`} onClick={() => onPick(b)}>
          {b.done ? '✓ ' : ''}{b.start}
        </button>
      ))}
      <button type="button" onClick={onCheckIn}>{checkedIn ? '✓ ' : ''}bilan</button>
    </nav>
  );
}

/** The steps of the session. One button, only when the next step is not already on screen. */
export function Guide({ time, steps, shown, checkIn, onOpen, onTick }: {
  time: string; steps: GuideStep[]; shown: string; checkIn: boolean;
  onOpen: (step: StepId | 'checkin') => void; onTick: (step: StepId) => void;
}) {
  const current = steps.find((s) => !s.done);
  return (
    <div className="guide">
      <ol>
        {steps.map((s) => (
          <li key={s.id} className={s.done ? 'done' : s === current ? 'now' : ''}>
            <button type="button" onClick={() => onOpen(s.id)}>
              {s.done ? '✓ ' : ''}{s.label}
              {s.id === 'exercises' && !s.done && <span className="dots" aria-label={`${s.count} sur 3`}>{'●'.repeat(s.count ?? 0)}{'○'.repeat(3 - (s.count ?? 0))}</span>}
            </button>
          </li>
        ))}
        <li className="until">{time}</li>
      </ol>
      <div className="row">
        {checkIn ? (
          <button type="button" className="btn" onClick={() => onOpen('checkin')}>Faire le bilan</button>
        ) : current ? (
          <>
            {shown !== current.id && <button type="button" className="btn" onClick={() => onOpen(current.id)}>{BUTTON[current.id]}</button>}
            {current.manual && <button type="button" className="link" onClick={() => onTick(current.id)}>Fait</button>}
            <button type="button" className="link" onClick={() => onTick(current.id)}>Passer cette étape</button>
          </>
        ) : (
          <span className="muted">Tout est fait pour cette séance.</span>
        )}
      </div>
    </div>
  );
}
