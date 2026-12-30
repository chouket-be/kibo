import { Busy } from '../components/Busy';
import { useCallback, useEffect, useState } from 'react';
import { RichContent, RichInline } from '../components/RichContent';
import { useStudyStore } from '../store/useStudyStore';
import { Answer } from './Answer';
import { type Mark, post, type PublicExercise, type Ref } from './api';
import { useScreen } from './context';
import { MarkView } from './MarkView';

const KIND: Record<string, string> = { calculation: 'calcul', explanation: 'explication', choice: 'choix', application: 'application' };

export function Exercise({ target, level, daysLeft, onTheory }: { target: Ref; level: number; daysLeft: number; onTheory: (section?: string) => void }) {
  const { recordAttempt } = useStudyStore();
  const { setScreen } = useScreen();
  const [ex, setEx] = useState<PublicExercise | null>(null);
  const [mark, setMark] = useState<Mark | null>(null);
  const [answer, setAnswer] = useState('');
  const [objection, setObjection] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const run = async (label: string, f: () => Promise<void>) => {
    setBusy(label);
    setError('');
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy('');
  };

  const load = useCallback(() => {
    void run('Écriture de ton exercice', async () => {
      setEx(null);
      setMark(null);
      setObjection('');
      setEx(await post<PublicExercise>('/api/exercise/next', { ref: target, context: { level, daysLeft } }));
    });
  }, [target.courseId, target.chapterId]);

  useEffect(load, [load]);
  useEffect(() => {
    setScreen({ ref: target, mode: ex && !mark ? 'hints-only' : 'coach', exerciseId: ex?.id });
  }, [ex?.id, !mark, target.courseId, target.chapterId]);

  const submit = (text: string, why?: string) =>
    run(why ? 'Nouvelle vérification…' : 'Correction…', async () => {
      setAnswer(text);
      const m = await post<Mark>('/api/exercise/submit', { id: ex!.id, answer: text, objection: why });
      setMark(m);
      recordAttempt(`${target.courseId}:${target.chapterId}`, m.id, { score: m.score, help: m.help, mistake: m.mistake, at: Date.now() });
      void post('/api/exercise/prepare', { ref: target, context: { level, daysLeft } });
    });

  return (
    <section className="card">
      {error && <p className="error">{error} <button type="button" className="btn btn-sm btn-secondary" onClick={load}>Réessayer</button></p>}
      {busy && <Busy key={busy} label={busy} usual="20 à 60 secondes" />}
      {ex && (
        <>
          <div className="row">
            <span className="muted">{KIND[ex.kind] ?? ex.kind}</span>
            <span className="grow" />
            <button type="button" className="link" onClick={() => onTheory(mark?.sectionId || undefined)}>Théorie</button>
            {!mark && (
              <>
                <button type="button" className="link" disabled={!!busy} onClick={() => run('Recherche d’un indice…', async () => {
                  const { hint } = await post<{ hint: string }>('/api/exercise/hint', { id: ex.id });
                  setEx((e) => e && { ...e, hints: [...e.hints, hint] });
                })}>Indice</button>
                <button type="button" className="link" disabled={!!busy} onClick={() => post('/api/exercise/skip', { id: ex.id }).then(load)}>Passer</button>
              </>
            )}
          </div>
          <RichContent markdown={ex.question} />
          {ex.hints.map((h, i) => (
            <p key={i} className="hint">💡 <RichInline text={h} /></p>
          ))}
          {!mark ? (
            <Answer key={ex.id} busy={!!busy} onSubmit={(t) => submit(t)} />
          ) : (
            <>
              <MarkView mark={mark} />
              <div className="row">
                <input className="grow" value={objection} onChange={(e) => setObjection(e.target.value)} placeholder="Pas d’accord avec la note ? Explique pourquoi." />
                <button type="button" className="btn btn-sm btn-secondary" disabled={!objection.trim() || !!busy} onClick={() => submit(answer, objection)}>Contester</button>
                {mark.sectionId && <button type="button" className="btn btn-sm btn-secondary" onClick={() => onTheory(mark.sectionId)}>Lire ce qui m’a manqué</button>}
                <button type="button" className="btn" onClick={load}>Exercice suivant</button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
