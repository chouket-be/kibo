import { Busy } from '../components/Busy';
import { useEffect, useRef, useState } from 'react';
import { post } from '../sprint/api';
import type { ExamSetup } from '../types/setup';
import { Problem, useAction, usePoll } from './parts';

interface Found { title: string; code: string; link: string; date: string; time: string; minutes: number | null; oral: boolean | null; conditions: string; quote: string; language: 'fr' | 'en' | 'nl' | null }
interface Discovery { stage: 'idle' | 'working' | 'done' | 'error'; doing: string; courses: Found[]; error?: string; step?: { value: number; max: number } }

type Read = Omit<ExamSetup, 'id' | 'language' | 'folders'> & Partial<Pick<ExamSetup, 'language'>>;

/** The courses read on the platform, added as they are: the student corrects or removes them below. */
export function Discover({ onFound, missing }: { onFound: (found: (Read & Pick<ExamSetup, 'language'>)[]) => void; missing: number }) {
  const action = useAction();
  const [state, refresh] = usePoll<Discovery>('/api/discover', 2000);
  const [link, setLink] = useState('');
  const [open, setOpen] = useState(false);
  // Only a search started here adds its courses: an old result would bring back the removed ones
  const asked = useRef(false);
  useEffect(() => {
    if (!asked.current || state?.stage !== 'done') return;
    asked.current = false;
    onFound(state.courses.map((c) => ({ code: c.code, title: c.title, date: c.date, time: c.time || '09:00', minutes: c.minutes ?? 120, oral: !!c.oral, conditions: c.conditions, links: [c.link], language: c.language ?? 'fr', ...(c.language && { languageChosen: true }) })));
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
      {state?.stage === 'error' && <Problem error={state.error ?? 'La recherche s’est arrêtée.'} />}
      <Problem error={action.error} />
    </section>
  );
}
