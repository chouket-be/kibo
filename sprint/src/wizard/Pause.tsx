import { post } from '../sprint/api';
import type { PrepareState } from '../types/setup';
import { Problem, useAction } from './parts';

const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

/** The account is spent: says until when, only as far as it is known, and lets the student try now. */
export function Pause({ state }: { state: PrepareState }) {
  const action = useAction();
  if (!state.pausedUntil) return null;
  return (
    <>
      <span>
        Limite de ton compte atteinte.{' '}
        {state.pauseKnown ? `La préparation reprend toute seule ${when(state.pausedUntil)}.` : 'Heure de reprise inconnue : Kibo réessaie toutes les 30 minutes.'}
      </span>{' '}
      <button type="button" className="btn btn-sm btn-secondary" disabled={action.busy} onClick={() => action.run(() => post('/api/prepare/retry', {}))}>Réessayer maintenant</button>
      <Problem error={action.error} />
    </>
  );
}
