import { useMemo, useState } from 'react';
import { FlashcardDeck } from '../components/FlashcardDeck';
import { RichContent, RichInline } from '../components/RichContent';
import { getChapter } from '../data';
import { cardKey, quizKey, useStudyStore } from '../store/useStudyStore';
import type { Ref } from './api';

export function Cards({ target }: { target: Ref }) {
  const cards = useMemo(
    () => getChapter(target.courseId, target.chapterId)!.flashcards.map((c) => ({ key: cardKey(target.courseId, target.chapterId, c.id), q: c.q, a: c.a, tag: c.tag })),
    [target.courseId, target.chapterId]
  );
  return <section className="card"><FlashcardDeck quiet cards={cards} defaultFilter="due" emptyMessage="Aucune carte à revoir dans ce chapitre." /></section>;
}

/** The built-in questions, marked by code: unseen and missed ones first. No AI needed. */
export function Quiz({ target }: { target: Ref }) {
  const { state, recordQuizAnswer } = useStudyStore();
  const chapter = getChapter(target.courseId, target.chapterId)!;
  const [order] = useState(() => {
    const rank = (id: string) => {
      const r = state.quizResults[quizKey(target.courseId, target.chapterId, id)];
      return !r ? 0 : !r.correct || r.missedAt ? 1 : 2;
    };
    return [...chapter.quiz].sort((a, b) => rank(a.id) - rank(b.id));
  });
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [shown, setShown] = useState(false);
  const q = order[i % order.length];
  if (!q) return null;
  const options = q.type === 'mcq' ? q.options : q.type === 'tf' ? ['Vrai', 'Faux'] : [];
  const expected = q.type === 'mcq' ? [q.answer].flat() : q.type === 'tf' ? [q.answer ? 0 : 1] : [];
  const record = (ok: boolean) => recordQuizAnswer(target.courseId, target.chapterId, q.id, ok);
  const check = () => {
    setShown(true);
    if (q.type !== 'short') record(expected.length === picked.length && expected.every((v) => picked.includes(v)));
  };
  const next = () => {
    setI(i + 1);
    setPicked([]);
    setShown(false);
  };
  return (
    <section className="card">
      {expected.length > 1 && <div className="muted">Plusieurs réponses</div>}
      <RichContent markdown={q.q} />
      {options.map((o, k) => (
        <button
          key={k}
          type="button"
          className={`option ${picked.includes(k) ? 'picked' : ''} ${shown && expected.includes(k) ? 'right' : shown && picked.includes(k) ? 'wrong' : ''}`}
          onClick={() => !shown && setPicked((p) => (expected.length > 1 ? (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]) : [k]))}
        >
          <RichInline text={o} />
        </button>
      ))}
      {shown && (
        <div>
          {q.type === 'short' && (
            <>
              <RichContent markdown={q.answer} />
              <div className="row">
                <button type="button" className="btn btn-sm" onClick={() => { record(true); next(); }}>Je l’avais</button>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => { record(false); next(); }}>Je l’ai raté</button>
              </div>
            </>
          )}
          <RichContent markdown={q.explain} />
        </div>
      )}
      <div className="row">
        <span className="grow" />
        {!shown ? <button type="button" className="btn" onClick={check}>Vérifier</button> : <button type="button" className="btn" onClick={next}>Suivant</button>}
      </div>
    </section>
  );
}
