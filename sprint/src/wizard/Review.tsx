import { Busy } from '../components/Busy';
import { useEffect, useRef, useState } from 'react';
import { post } from '../sprint/api';
import type { ExamSetup, OutlineChapter, PrepareState } from '../types/setup';
import { Problem, Quota, useAction, usePoll } from './parts';

interface Outline { chapters: (OutlineChapter & { state?: 'ready' | 'todo' })[] }

/** The chapters proposed for each course. Nothing is written before the student confirms. */
export function Review({ exams, onNext }: { exams: ExamSetup[]; onNext: () => void }) {
  const [outlines, setOutlines] = useState<Record<string, Outline>>({});
  const [doing, setDoing] = useState('');
  const action = useAction();
  const started = useRef(false);

  const load = (redo?: string) =>
    action.run(async () => {
      for (const e of exams) {
        if (redo && redo !== e.id) continue;
        setDoing(`Lecture des fichiers de « ${e.title} » (une à deux minutes)…`);
        const found = await post<Outline>('/api/outline', { courseId: e.id, redo: !!redo });
        setOutlines((all) => ({ ...all, [e.id]: found }));
      }
      setDoing('');
    });
  useEffect(() => {
    if (!started.current) void load();
    started.current = true;
  }, []);

  const set = (id: string, chapters: OutlineChapter[]) => setOutlines((all) => ({ ...all, [id]: { ...all[id], chapters } }));
  const all = exams.every((e) => outlines[e.id]?.chapters.some((c) => c.include));
  const confirm = () =>
    action.run(async () => {
      for (const e of exams) await post('/api/outline/save', { courseId: e.id, outline: outlines[e.id] });
      await post('/api/prepare', {});
      onNext();
    });

  return (
    <>
      <p>Voici les chapitres proposés. Décoche, renomme ou déplace ce qui ne convient pas.</p>
      {exams.map((e) => {
        const o = outlines[e.id];
        if (!o) return null;
        return (
          <section key={e.id} className="card">
            <h2>{e.title}</h2>
            {o.chapters.map((c, i) => (
              <div key={c.id} className="row">
                <input type="checkbox" checked={c.include} aria-label="Garder ce chapitre" onChange={(x) => set(e.id, o.chapters.map((k) => (k.id === c.id ? { ...k, include: x.target.checked } : k)))} />
                <input className="grow" value={c.title} title={c.description} onChange={(x) => set(e.id, o.chapters.map((k) => (k.id === c.id ? { ...k, title: x.target.value } : k)))} />
                <span className="muted">{c.files.length} fichier{c.files.length > 1 ? 's' : ''} · {c.state === 'ready' ? 'déjà écrit' : 'à écrire'}</span>
                <button type="button" className="link-btn" disabled={i === 0} aria-label="Monter" onClick={() => { const next = [...o.chapters]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; set(e.id, next); }}>↑</button>
              </div>
            ))}
            <button type="button" className="link-btn" disabled={action.busy} onClick={() => load(e.id)}>Refaire la proposition</button>
          </section>
        );
      })}
      <Quota />
      {action.busy && doing && <Busy key={doing} label={doing} usual="1 à 2 minutes par cours" />}
      <Problem error={action.error} />
      {action.error && <button type="button" className="btn btn-secondary" onClick={() => load()}>Réessayer</button>}
      <button type="button" className="btn" disabled={!all || action.busy} onClick={confirm}>Créer mes chapitres</button>
    </>
  );
}

export function Prepare() {
  const [s] = usePoll<PrepareState>('/api/prepare', 2000);
  const action = useAction();
  if (!s) return <Busy label="Vérification" />;
  const start = () => {
    window.location.hash = '';
    window.location.reload();
  };
  return (
    <>
      <p>Tes agents écrivent tes chapitres, celui de l’examen le plus proche d’abord. Compte quelques minutes par chapitre. Tu peux commencer dès que le premier est prêt.</p>
      <p><strong>{s.done} chapitre{s.done > 1 ? 's' : ''} sur {s.total}</strong></p>
      <div className="busy-bar" role="progressbar" aria-label="Chapitres prêts" aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={s.done}>
        <i style={{ width: `${(s.done / (s.total || 1)) * 100}%` }} />
      </div>
      {s.running && s.pausedUntil && <p className="muted">Limite de ton abonnement atteinte. Reprise automatique {new Date(s.pausedUntil).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.</p>}
      {s.running && !s.pausedUntil && <Busy key={s.doing} label={s.doing || 'Préparation'} value={s.step?.value} max={s.step?.max} usual="1 à 2 minutes par étape" />}
      {s.warnings.map((w) => <p key={w} className="muted">{w}</p>)}
      {s.errors.map((e) => <Problem key={e.title} error={`« ${e.title} » : ${e.message}`} />)}
      {!s.running && s.done < s.total && <button type="button" className="btn btn-secondary" onClick={() => action.run(() => post('/api/prepare', {}))}>Reprendre</button>}
      <button type="button" className="btn" disabled={s.done < 1} onClick={start}>Commencer à étudier</button>
      <Problem error={action.error} />
    </>
  );
}
