import { Busy } from '../components/Busy';
import { useEffect, useRef, useState } from 'react';
import { post } from '../sprint/api';
import type { ExamSetup, Settings, WizardStep } from '../types/setup';
import { ResetLink } from '../sprint/ResetLink';
import { withLanguage } from '../utils/language';
import { Courses } from './Courses';
import { Prepare } from './Prepare';
import { Agent, Drive, Line, Problem, usePoll } from './parts';

type Screen = 'agent' | 'courses' | 'done';
const TITLES: Record<Screen, string> = { agent: 'Ton assistant', courses: 'Tes cours', done: 'Kibo prépare tout' };

/** Where a student who left the former six screens comes back. */
const screenOf = (step: WizardStep): Screen =>
  step === 'done' ? 'done' : ['exams', 'sources', 'review', 'courses'].includes(step) ? 'courses' : 'agent';

interface Checks { disk: boolean; internet: boolean; chrome: boolean }

export function Wizard({ initial, from }: { initial: Settings; from?: WizardStep }) {
  const [screen, setScreen] = useState<Screen>(() => screenOf(from ?? initial.step));
  const [exams, store] = useState<ExamSetup[]>(() => initial.exams.map(withLanguage));
  const [error, setError] = useState('');
  // One write after the other: a letter typed while the last one is saving must not be lost
  const queue = useRef(Promise.resolve());
  const write = (task: () => Promise<unknown>) => {
    queue.current = queue.current.then(async () => {
      setError('');
      await task();
    }).catch((e: Error) => setError(e.message));
  };
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  // Every card passes here, wherever it comes from, and is saved: closing the window loses nothing
  const setExams = (next: ExamSetup[]) => {
    const cards = next.map(withLanguage);
    store(cards);
    // The caller learns that its cards were not saved; the writes that follow go on
    const saved = queue.current.then(async () => {
      setError('');
      await post('/api/settings', { exams: cards });
    });
    queue.current = saved.catch((e: Error) => setError(e.message));
    return saved;
  };
  const go = (next: Screen) =>
    write(async () => {
      if (next === 'done') await post('/api/start', {});
      else await post('/api/settings', { step: next });
      if (window.location.hash) history.replaceState(null, '', window.location.pathname);
      setScreen(next);
    });

  return (
    <main className="wizard">
      <div className="steps" aria-hidden>
        {(Object.keys(TITLES) as Screen[]).map((s, i) => <i key={s} className={i <= Object.keys(TITLES).indexOf(screen) ? 'done' : ''} />)}
      </div>
      <h1>{TITLES[screen]}</h1>
      {screen === 'agent' && (
        <>
          <Computer />
          <Agent onReady={() => go('courses')} />
          <details>
            <summary>J’utilise déjà Kibo sur un autre ordinateur</summary>
            <Drive onDone={() => go('courses')} />
          </details>
          {/Electron/.test(navigator.userAgent) && <a className="link-btn" href="kibo://app">Je n’ai pas d’examen à préparer</a>}
        </>
      )}
      {screen === 'courses' && <Courses exams={exams} onChange={setExams} onStart={() => go('done')} />}
      {screen === 'done' && <Prepare />}
      <Problem error={error} />
      {screen === 'courses' && <button type="button" className="link-btn" onClick={() => go('agent')}>← Changer d’assistant</button>}
      <ResetLink />
    </main>
  );
}

/** Said only when something is in the way. */
function Computer() {
  const [c] = usePoll<Checks>('/api/checks', 5000);
  if (!c) return <Busy label="Vérification de ton ordinateur" usual="quelques secondes" />;
  if (c.internet && c.disk && c.chrome) return null;
  return (
    <ul className="checks">
      {!c.internet && <Line ok={false}>Connecte-toi à internet</Line>}
      {!c.disk && <Line ok={false}>Libère au moins 2 Go sur le disque</Line>}
      {!c.chrome && (
        <Line ok={false}>
          Installe Google Chrome pour lire ton site de cours : <a href="https://www.google.com/chrome/" target="_blank" rel="noreferrer">le télécharger</a>
        </Line>
      )}
    </ul>
  );
}
