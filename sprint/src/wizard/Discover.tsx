import { Busy } from '../components/Busy';
import { useEffect, useRef, useState } from 'react';
import { post } from '../sprint/api';
import { Problem, useAction, usePoll } from './parts';

interface Dated { link: string; date: string; time: string; minutes: number | null; oral: boolean | null; conditions: string; language: 'fr' | 'en' | 'nl' | null }
interface Discovery { stage: 'idle' | 'working' | 'done' | 'error'; doing: string; courses: Listed[]; error?: string; dating: boolean; dates: Dated[]; dateError?: string; step?: { value: number; max: number } }
export interface Listed { title: string; code: string; link: string }

/** The courses come first; `onListed` answers with the ones whose dates are still wanted. */
export function Discover({ onListed, onDated, missing }: { onListed: (courses: Listed[]) => string[]; onDated: (dates: Dated[]) => void; missing: number }) {
  const action = useAction();
  const [state, refresh] = usePoll<Discovery>('/api/discover', 2000);
  const [link, setLink] = useState('');
  const [open, setOpen] = useState(false);
  // Only a search started here adds its courses: an old result would bring back the removed ones
  const asked = useRef(false);
  const dating = useRef(false);
  useEffect(() => {
    if (asked.current && state?.stage === 'done') {
      asked.current = false;
      const links = onListed(state.courses);
      // Asked even for none, so that the window is let go
      void post('/api/discover/dates', { links }).then(() => {
        dating.current = true;
        refresh();
      });
    } else if (dating.current && state && !state.dating) {
      dating.current = false;
      onDated(state.dates);
    }
  }, [state]);

  return (
    <section className="card">
      <h2>Depuis ton site de cours</h2>
      <p>Colle l’adresse de ton site (Moodle). Une fenêtre s’ouvre : connecte-toi, va sur « Mes cours ». Kibo trouve tes cours, leurs dates et leurs documents.</p>
      {missing > 0 && <p><strong>{missing > 1 ? `${missing} cours n’ont pas encore de documents` : 'Un cours n’a pas encore de documents'}.</strong> Ouvre ton Moodle ici : Kibo reconnaît tes cours et les télécharge.</p>}
      <div className="row">
        <input className="grow" type="url" aria-label="Adresse de Moodle" placeholder="https://moodle.…" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="button" className="btn btn-sm btn-secondary" disabled={!link.trim() || action.busy || state?.stage === 'working'} onClick={() => action.run(async () => { await post('/api/discover/open', { link: link.trim() }); setOpen(true); })}>Ouvrir Moodle</button>
      </div>
      {open && state?.stage !== 'working' && (
        <button type="button" className="btn" onClick={() => action.run(async () => { await post('/api/discover/start', {}); asked.current = true; setOpen(false); refresh(); })}>Je suis sur « Mes cours », cherche-les</button>
      )}
      {state?.stage === 'working' && <Busy label={`${state.doing}. Kibo travaille en arrière-plan.`} value={state.step?.value} max={state.step?.max} usual="1 à 3 minutes" />}
      {state?.dating && <Busy label={state.doing || 'Lecture des dates d’examen'} value={state.step?.value} max={state.step?.max} usual="1 à 3 minutes" />}
      {state?.dateError && <p className="muted">Toutes les dates d’examen n’ont pas été lues : {state.dateError} Les documents se téléchargent quand même ; ajoute les dates manquantes sur les cartes.</p>}
      {state?.stage === 'error' && <Problem error={state.error ?? 'La recherche s’est arrêtée.'} />}
      <Problem error={action.error} />
    </section>
  );
}
