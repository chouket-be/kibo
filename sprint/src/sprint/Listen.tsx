import { Busy } from '../components/Busy';
import { useCallback, useEffect, useState } from 'react';
import type { Status } from '../../server/audio';
import type { Rating } from '../../server/learner';
import { get, post, type Ref } from './api';

const RATE: [Rating, string][] = [['clear', 'Clair'], ['dense', 'Trop dense'], ['basic', 'Trop simple'], ['analogies', 'Plus d’exemples']];
const WAIT: Partial<Record<Status['stage'], string>> = { writing: 'Écriture du texte (une à deux minutes)…', speaking: 'Enregistrement de la voix…' };
const n = (x: number) => x.toLocaleString('fr-FR');

/** The spoken summary of a chapter. Nothing is generated without a click. */
export function Listen({ target }: { target: Ref }) {
  const [s, setS] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => get<Status>(`/api/audio?courseId=${target.courseId}&chapterId=${target.chapterId}`).then(setS).catch((e: Error) => setError(e.message)),
    [target.courseId, target.chapterId]
  );
  useEffect(() => void load(), [load]);
  const running = s?.stage === 'writing' || s?.stage === 'speaking';
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(id);
  }, [running, load]);

  const make = async () => {
    setBusy(true);
    setError('');
    try {
      setS(await post<Status>('/api/audio', { ref: target }));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const rate = (id: string, rating: Rating) =>
    post('/api/audio/feedback', { id, rating }).then(load).catch((e: Error) => setError(e.message));

  if (!s) return error ? <p className="error">{error}</p> : null;
  const { latest } = s;
  const cost = `environ ${s.minutes} min · jusqu’à ${n(s.chars)} crédits${s.credits === null ? '' : `, il en reste ${n(s.credits)}`}`;
  return (
    <div className="listen">
      {latest && (
        <>
          <audio key={latest.id} controls preload="metadata" src={`/api/audio/file/${latest.id}`} />
          <div className="row">
            <span className="muted">Fait pour le niveau {latest.level}</span>
            <span className="grow" />
            {RATE.map(([id, label]) => (
              <button key={id} type="button" className={`btn btn-sm ${latest.feedback === id ? '' : 'btn-secondary'}`} onClick={() => rate(latest.id, id)}>{label}</button>
            ))}
          </div>
        </>
      )}
      {running ? (
        <Busy key={s.stage} label={WAIT[s.stage] ?? ''} />
      ) : (
        <div className="row">
          <button type="button" className={`btn btn-sm ${latest ? 'btn-secondary' : ''}`} disabled={busy} onClick={make}>
            {s.stage === 'error' ? 'Réessayer' : latest ? 'Nouvelle version' : 'Écouter'}
          </button>
          <span className="muted">{latest && latest.band !== s.band ? `Ton niveau est maintenant ${s.level}. ` : ''}{cost}</span>
        </div>
      )}
      {(error || s.error) && <p className="error">{error || s.error}</p>}
    </div>
  );
}
