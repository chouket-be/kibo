import { Busy } from '../components/Busy';
import { useState } from 'react';
import { post } from '../sprint/api';
import type { ExamSetup } from '../types/setup';
import { Problem, useAction, usePoll } from './parts';

interface Found { title: string; code: string; link: string; date: string; time: string; minutes: number | null; oral: boolean | null; conditions: string; quote: string; language: 'fr' | 'en' | 'nl' | null }
interface Discovery { stage: 'idle' | 'working' | 'done' | 'error'; doing: string; courses: Found[]; error?: string; step?: { value: number; max: number } }

/** The courses read on the platform, for the student to tick and correct. */
export function Discover({ onAdd }: { onAdd: (found: (Omit<ExamSetup, 'id' | 'language' | 'folders'> & Partial<Pick<ExamSetup, 'language'>>)[]) => void }) {
  const action = useAction();
  const [state, refresh] = usePoll<Discovery>('/api/discover', 2000);
  const [link, setLink] = useState('');
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const courses = state?.courses ?? [];

  return (
    <section className="card">
      <h2>Trouver mes cours sur Moodle</h2>
      <p>Colle l’adresse de ton Moodle. Une fenêtre s’ouvre : connecte-toi et va sur la page « Mes cours ».</p>
      <div className="row">
        <input className="grow" type="url" aria-label="Adresse de Moodle" placeholder="https://moodle.…" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="button" className="btn btn-sm btn-secondary" disabled={!link.trim() || action.busy || state?.stage === 'working'} onClick={() => action.run(async () => { await post('/api/discover/open', { link: link.trim() }); setOpen(true); })}>Ouvrir Moodle</button>
      </div>
      {open && state?.stage !== 'working' && (
        <button type="button" className="btn" onClick={() => action.run(async () => { await post('/api/discover/start', {}); setOpen(false); refresh(); })}>Je suis sur « Mes cours », cherche-les</button>
      )}
      {state?.stage === 'working' && <Busy label={`${state.doing}. Laisse la fenêtre ouverte.`} value={state.step?.value} max={state.step?.max} usual="1 à 3 minutes" />}
      {state?.stage === 'error' && <Problem error={state.error ?? 'La recherche s’est arrêtée.'} />}
      {courses.map((c) => (
        <label key={c.link} className="row">
          <input type="checkbox" checked={!off[c.link]} onChange={(e) => setOff({ ...off, [c.link]: !e.target.checked })} />
          <span className="grow">
            {c.title}
            <br />
            <span className="muted">{c.date ? `Examen le ${new Date(`${c.date}T12:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}${c.time ? ` à ${c.time}` : ''}, lu dans « ${c.quote} »` : 'Date non trouvée : tu la complèteras.'}</span>
          </span>
        </label>
      ))}
      {state?.stage === 'done' && courses.length > 0 && (
        <button
          type="button"
          className="btn"
          onClick={() => onAdd(courses.filter((c) => !off[c.link]).map((c) => ({ code: c.code, title: c.title, date: c.date, time: c.time || '09:00', minutes: c.minutes ?? 120, oral: !!c.oral, conditions: c.conditions, links: [c.link], ...(c.language && { language: c.language, languageChosen: true }) })))}
        >
          Ajouter ces cours ci-dessous
        </button>
      )}
      <Problem error={action.error} />
    </section>
  );
}
