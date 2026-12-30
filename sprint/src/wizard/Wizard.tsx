import { Busy } from '../components/Busy';
import { useEffect, useState } from 'react';
import { post } from '../sprint/api';
import type { ExamSetup, Settings, WizardStep } from '../types/setup';
import { ResetLink } from '../sprint/ResetLink';
import { withLanguage } from '../utils/language';
import { Exams } from './Exams';
import { Prepare, Review } from './Review';
import { Agent, Drive, Line, Problem, useAction, usePoll } from './parts';
import { Sources } from './Sources';

const ORDER: WizardStep[] = ['welcome', 'agent', 'drive', 'exams', 'sources', 'review'];
const TITLES: Record<WizardStep, string> = {
  welcome: 'Bienvenue',
  agent: 'Tes agents',
  drive: 'Google Drive',
  exams: 'Mes examens',
  sources: 'Mes cours',
  review: 'Vérification',
  done: 'Préparation',
};

interface Checks { disk: boolean; internet: boolean; chrome: boolean }

export function Wizard({ initial, from }: { initial: Settings; from?: WizardStep }) {
  const [step, setStep] = // A step saved under its former name
  useState<WizardStep>(from ?? ((initial.step as string) === 'gemini' ? 'agent' : initial.step));
  const [exams, store] = useState<ExamSetup[]>(() => initial.exams.map(withLanguage));
  // Every card passes here, wherever it comes from: the calendar, Moodle or the keyboard
  const setExams = (next: ExamSetup[]) => store(next.map(withLanguage));
  const [day, setDay] = useState(initial.day);
  const action = useAction();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // Where the student is, so that closing the window loses nothing
  const go = (next: WizardStep, patch: Partial<Settings> = {}) =>
    action.run(async () => {
      await post('/api/settings', { ...patch, step: next });
      if (window.location.hash) history.replaceState(null, '', window.location.pathname);
      setStep(next);
    });
  const back = ORDER[ORDER.indexOf(step) - 1];

  return (
    <main className="wizard">
      <div className="steps" aria-hidden>
        {ORDER.map((s, i) => <i key={s} className={step === 'done' || i <= ORDER.indexOf(step) ? 'done' : ''} />)}
      </div>
      <h1>{TITLES[step]}</h1>
      {step === 'welcome' && <Welcome onNext={() => go('agent')} />}
      {step === 'agent' && <Agent onReady={() => go('drive')} />}
      {step === 'drive' && <Drive onDone={() => go('exams')} />}
      {step === 'exams' && <Exams exams={exams} day={day} onChange={setExams} onDay={setDay} onNext={() => go('sources', { exams, day })} />}
      {step === 'sources' && <Sources exams={exams} onChange={(next) => { setExams(next); void post('/api/settings', { exams: next }); }} onNext={() => go('review')} />}
      {step === 'review' && <Review exams={exams} onNext={() => go('done')} />}
      {step === 'done' && <Prepare />}
      <Problem error={action.error} />
      {back && step !== 'welcome' && <button type="button" className="link-btn" onClick={() => go(back)}>← Revenir à « {TITLES[back]} »</button>}
      <ResetLink />
    </main>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const [c] = usePoll<Checks>('/api/checks', 5000);
  return (
    <>
      <p>Kibo prépare ta session : un plan jour par jour, des résumés, des exercices corrigés et un coach, à partir de tes propres cours. On règle tout ici, une étape à la fois.</p>
      {!c ? (
        <Busy label="Vérification de ton ordinateur" usual="quelques secondes" />
      ) : (
        <ul className="checks">
          <Line ok={c.internet}>Connexion à internet</Line>
          <Line ok={c.disk}>Au moins 2 Go libres sur le disque</Line>
          <Line ok={c.chrome}>
            Google Chrome est installé (pour lire ton site de cours)
            {!c.chrome && <> : <a href="https://www.google.com/chrome/" target="_blank" rel="noreferrer">le télécharger</a></>}
          </Line>
        </ul>
      )}
      <button type="button" className="btn" disabled={!c || !c.internet} onClick={onNext}>Commencer</button>
    </>
  );
}
