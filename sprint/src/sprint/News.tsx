import { useState } from 'react';
import type { CalendarChange, CalendarState, PrepareState, WatchState } from '../types/setup';
import { dayLabel, hourLabel } from '../utils/calendarText';
import { Problem, useAction, usePoll } from '../wizard/parts';
import { post } from './api';

/** What arrived in the followed folders, where it went, and what still needs the student. */
export function News({ asked, warnings, onManage }: { asked: number; warnings: PrepareState['warnings']; onManage: () => void }) {
  const [w, refresh] = usePoll<WatchState>('/api/watch', 10_000);
  const [closed, setClosed] = useState(0);
  if (!w) return null;
  const notes = [...w.left, ...warnings];
  const waiting = w.waiting === 'quota' ? 'Ton quota Gemini est presque épuisé : les nouveaux fichiers seront étudiés plus tard.' : w.waiting === 'error' ? `Les nouveaux fichiers n’ont pas pu être étudiés (${w.error}). Sprint réessaiera.` : '';
  const something = w.news.length || w.google.length || notes.length || waiting;
  if (!something && asked <= closed) return null;
  return (
    <section className="card">
      <strong>Tes dossiers</strong>
      {!something && <p className="muted">{w.checking ? 'Vérification…' : 'Rien de nouveau.'}</p>}
      {w.news.map((n) => (
        <p key={`${n.at}-${n.name}`}>
          {n.name} <span className="muted">· {n.course} · {n.kind === 'replaced' ? 'mis à jour' : 'nouveau'}{n.where ? ` · ${n.where}` : ' · en attente'}</span>
        </p>
      ))}
      {waiting && <p className="muted">{waiting}</p>}
      {notes.map((t) => <p key={t} className="muted">{t}</p>)}
      {w.google.map((g) => <Google key={g.courseId} course={g} onDone={refresh} />)}
      <div className="row">
        {w.news.length > 0 && (
          <>
            <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>Actualiser l’écran</button>
            <button type="button" className="link" onClick={onManage}>Écarter ou ranger autrement</button>
          </>
        )}
        <span className="grow" />
        <button type="button" className="link" onClick={() => void post('/api/watch/seen', {}).then(() => { setClosed(asked); refresh(); })}>Vu</button>
      </div>
    </section>
  );
}

/** Google Docs are only shortcuts in the Drive: the student's own session has to fetch them. */
function Google({ course, onDone }: { course: WatchState['google'][number]; onDone: () => void }) {
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [missed, setMissed] = useState(0);
  const { courseId, count } = course;
  return (
    <div>
      <div className="row">
        <span className="grow">{course.title} : {count} document{count > 1 ? 's' : ''} Google à récupérer{open && '. Connecte-toi dans la fenêtre, puis clique sur « Récupérer ».'}</span>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              if (!open) {
                await post('/api/google/open', { courseId });
                return setOpen(true);
              }
              setMissed((await post<{ missed: number }>('/api/google/fetch', { courseId })).missed);
              setOpen(false);
              onDone();
            })
          }
        >
          {action.busy ? 'Un instant…' : open ? 'Récupérer' : 'Ouvrir Google'}
        </button>
      </div>
      {missed > 0 && <p className="muted">{missed} document{missed > 1 ? 's' : ''} non récupéré{missed > 1 ? 's' : ''} : vérifie que tu es connecté avec le bon compte.</p>}
      <Problem error={action.error} />
    </div>
  );
}

const moment = (e: { date: string; time: string }) => `${dayLabel(e.date)}${e.time ? ` à ${hourLabel(e.time)}` : ''}`;

function told({ title, from, to }: CalendarChange): string {
  if (to) return `L’examen de ${title} passe du ${from ? moment(from) : '?'} au ${moment(to)}.`;
  return `L’examen de ${title} n’est plus à la même date dans ton calendrier${from ? ` (il était le ${moment(from)})` : ''}. Vérifie auprès de ta faculté.`;
}

/** An exam that moved in the calendar. The plan only changes when the student says so. */
export function CalendarNews() {
  const [calendar, refresh] = usePoll<CalendarState>('/api/calendar', 60_000);
  const action = useAction();
  if (!calendar?.changes.length && !calendar?.failing) return null;
  const answer = (id: string, apply: boolean) =>
    action.run(async () => {
      await post('/api/calendar/change', { id, apply });
      if (apply) window.location.reload();
      refresh();
    });
  return (
    <section className="card">
      <strong>Ton calendrier</strong>
      {calendar.changes.map((c) => (
        <div key={c.id} className="row">
          <span className="grow">{told(c)}</span>
          {c.to && <button type="button" className="btn btn-sm" disabled={action.busy} onClick={() => void answer(c.id, true)}>Mettre à jour</button>}
          <button type="button" className="link" disabled={action.busy} onClick={() => void answer(c.id, false)}>{c.to ? 'Garder ma date' : 'Vu'}</button>
        </div>
      ))}
      {calendar.failing && <p className="muted">Ton calendrier ne répond plus depuis quelques jours. Redonne son lien dans « Mes cours ».</p>}
      <Problem error={action.error} />
    </section>
  );
}
