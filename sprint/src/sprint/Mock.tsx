import { Busy } from '../components/Busy';
import { useEffect, useState } from 'react';
import { RichContent } from '../components/RichContent';
import { getCourse } from '../data';
import { useStudyStore } from '../store/useStudyStore';
import type { CourseId } from '../types/course';
import { formatTimerMMSS } from '../utils/examTime';
import { Answer } from './Answer';
import { type Mark, post, type PublicExercise } from './api';
import { useScreen } from './context';
import { MarkView } from './MarkView';

const durationOf = (label: string) => {
  const h = label.match(/(\d+) h(?: (\d+))?/);
  return h ? Number(h[1]) * 60 + Number(h[2] ?? 0) : Number.parseInt(label, 10) || 120;
};

export function Mock({ courseId, onClose }: { courseId: CourseId; onClose: () => void }) {
  const { recordAttempt } = useStudyStore();
  const { setScreen } = useScreen();
  // As long as the real exam, one question every twelve minutes
  const minutes = Math.max(30, getCourse(courseId).exam.examDay ? 120 : durationOf(getCourse(courseId).exam.durationLabel));
  const size = { count: Math.min(14, Math.max(5, Math.round(minutes / 12))), minutes };
  const [questions, setQuestions] = useState<PublicExercise[] | null>(null);
  const [since, setSince] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [marks, setMarks] = useState<Mark[] | null>(null);
  const [at, setAt] = useState(0);
  const [left, setLeft] = useState(size.minutes * 60);
  const [busy, setBusy] = useState('');
  const [marked, setMarked] = useState<number>();
  const [error, setError] = useState('');

  useEffect(() => {
    setScreen({ mode: questions && !marks ? 'off' : 'coach' });
  }, [!!questions, !!marks]);
  useEffect(() => {
    if (!questions || marks) return;
    const end = since + size.minutes * 60_000;
    const id = window.setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(id);
  }, [since, !!marks]);

  const start = async () => {
    setBusy(`Écriture de ${size.count} nouvelles questions. Cela prend plusieurs minutes : va chercher de l’eau, libère ton bureau.`);
    setError('');
    try {
      const chapters = getCourse(courseId).chapters.map((c) => c.id).sort(() => Math.random() - 0.5);
      const r = await post<{ questions: PublicExercise[] }>('/api/mock', { courseId, chapterIds: chapters, count: size.count });
      setQuestions(r.questions);
      setSince(Date.now());
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy('');
  };

  const finish = async () => {
    const done: Mark[] = [];
    setError('');
    for (const [i, q] of questions!.entries()) {
      setBusy(`Correction de la question ${i + 1} sur ${questions!.length}`);
      setMarked(i);
      try {
        const m = await post<Mark>('/api/exercise/submit', { id: q.id, answer: answers[q.id] ?? '(pas de réponse)' });
        done.push(m);
        recordAttempt(`${q.courseId}:${q.chapterId}`, m.id, { score: m.score, help: false, mistake: m.mistake, at: Date.now() });
      } catch (e) {
        setError((e as Error).message);
      }
    }
    setMarks(done);
    setBusy('');
  };

  const total = marks?.reduce((a, m) => a + m.got, 0) ?? 0, max = marks?.reduce((a, m) => a + m.points, 0) ?? 0;
  const q = questions?.[at];

  return (
    <section className="card">
      <div className="row">
        <strong>Examen blanc {getCourse(courseId).code}</strong>
        <span className="grow" />
        {questions && !marks && <span className={`timer ${left === 0 ? 'bad' : ''}`}>{formatTimerMMSS(left)}</span>}
        <button type="button" className="btn btn-sm btn-secondary" onClick={onClose}>Quitter</button>
      </div>
      {error && <p className="error">{error}</p>}
      {busy && <Busy label={busy} value={marked} max={marked === undefined ? undefined : questions?.length} usual="plusieurs minutes" />}
      {!questions && !busy && (
        <>
          <p>{size.count} questions, {size.minutes} minutes, sans coach ni notes.</p>
          <button type="button" className="btn" onClick={start}>Commencer</button>
        </>
      )}
      {questions && !marks && q && (
        <>
          <div className="row">
            {questions.map((x, i) => (
              <button key={x.id} type="button" className={`btn btn-sm ${i === at ? '' : 'btn-secondary'}`} onClick={() => setAt(i)}>
                {i + 1}{answers[x.id] ? ' ✓' : ''}
              </button>
            ))}
          </div>
          <div className="muted mono">{q.points} pt</div>
          <RichContent markdown={q.question} />
          {answers[q.id] ? (
            <>
              <pre className="kept">{answers[q.id]}</pre>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setAnswers(({ [q.id]: _, ...rest }) => rest); }}>Refaire cette réponse</button>
            </>
          ) : (
            <Answer key={q.id} busy={false} onSubmit={(t) => { setAnswers((a) => ({ ...a, [q.id]: t })); setAt(Math.min(at + 1, questions.length - 1)); }} />
          )}
          <button type="button" className="btn btn-danger" disabled={!!busy} onClick={finish}>Terminer et tout corriger</button>
        </>
      )}
      {marks && (
        <>
          <h2>{total} / {max} pt ({max ? Math.round((100 * total) / max) : 0}%)</h2>
          {marks.map((m, i) => (
            <details key={m.id}>
              <summary>Question {i + 1} : {m.got}/{m.points}</summary>
              <RichContent markdown={questions!.find((x) => x.id === m.id)!.question} />
              <MarkView mark={m} />
            </details>
          ))}
        </>
      )}
    </section>
  );
}
