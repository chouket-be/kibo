import { Busy } from '../components/Busy';
import { useEffect } from 'react';
import { post } from '../sprint/api';
import type { PrepareState } from '../types/setup';
import { Problem, useAction, usePoll } from './parts';
import { Pause } from './Pause';

export function Prepare() {
  const [s] = usePoll<PrepareState>('/api/prepare', 2000);
  const action = useAction();
  const ready = !!s && s.done > 0;
  // The first chapter is enough to start: the others are written behind
  useEffect(() => {
    if (!ready) return;
    window.location.hash = '';
    window.location.reload();
  }, [ready]);
  if (!s) return <Busy label="Vérification" />;
  return (
    <>
      <p>Kibo écrit tes chapitres, l’examen le plus proche d’abord. L’application s’ouvre toute seule dès que le premier est prêt, dans quelques minutes.</p>
      {s.total > 0 && <p><strong>{s.done} chapitre{s.done > 1 ? 's' : ''} prêt{s.done > 1 ? 's' : ''} sur {s.total}</strong></p>}
      {s.running && s.pausedUntil && <p><Pause state={s} /></p>}
      {s.running && !s.pausedUntil && <Busy key={s.doing} label={s.doing || 'Préparation'} value={s.step?.value} max={s.step?.max} usual="1 à 2 minutes par étape" />}
      {s.warnings.map((w) => <p key={w} className="muted">{w}</p>)}
      {s.errors.map((e) => <Problem key={e.title} error={`« ${e.title} » : ${e.message}`} />)}
      {!s.running && <button type="button" className="btn btn-secondary" onClick={() => action.run(() => post('/api/prepare', {}))}>Réessayer</button>}
      <Problem error={action.error} />
    </>
  );
}
