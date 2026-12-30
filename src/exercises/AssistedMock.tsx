import { useEffect, useState } from 'react';
import { PageHeader } from '../components/Kibo';
import { RichContent } from '../components/RichContent';
import { post } from '../engine/api';
import { fmt, useI18n } from '../i18n';
import { useStudyStore } from '../store/useStudyStore';
import type { CourseMeta } from '../types/course';
import { formatTimerMMSS } from '../utils/examTime';
import { Answer } from './Answer';
import { drawn } from './drawn';
import { MarkView } from './MarkView';
import type { Mark, PublicExercise } from './types';

const durationOf = (label: string) => {
  const h = label.match(/(\d+) ?h(?: ?(\d+))?/);
  return h ? Number(h[1]) * 60 + Number(h[2] ?? 0) : Number.parseInt(label, 10) || 120;
};

/** A mock exam with new questions, written and marked by the assistant. */
export function AssistedMock({ course }: { course: CourseMeta }) {
  const { t } = useI18n();
  const { recordAttempt } = useStudyStore();
  // As long as the real exam, one question every twelve minutes
  const minutes = Math.max(30, durationOf(course.exam.durationLabel));
  const count = Math.min(14, Math.max(5, Math.round(minutes / 12)));
  const [questions, setQuestions] = useState<PublicExercise[] | null>(null);
  const [since, setSince] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sheets, setSheets] = useState<Record<string, string[]>>({});
  const [marks, setMarks] = useState<Mark[] | null>(null);
  const [at, setAt] = useState(0);
  const [left, setLeft] = useState(minutes * 60);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!questions || marks) return;
    const end = since + minutes * 60_000;
    const id = window.setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(id);
  }, [since, !!marks]);

  const start = async () => {
    setBusy(fmt(t.exercise.mockWriting, { n: count }));
    setError('');
    try {
      const chapterIds = course.chapters.map((c) => c.id).sort(() => Math.random() - 0.5);
      const r = await post<{ questions: PublicExercise[] }>('/api/mock', { courseId: course.id, chapterIds, count });
      setLeft(minutes * 60);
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
      setBusy(fmt(t.exercise.mockMarking, { i: i + 1, n: questions!.length }));
      try {
        const m = await post<Mark>('/api/exercise/submit', { id: q.id, answer: answers[q.id] ?? '-', pages: drawn(answers[q.id] ?? '', sheets[q.id] ?? []) });
        done.push(m);
        recordAttempt(q.courseId, q.chapterId, m.id, { score: m.score, help: false, mistake: m.mistake, at: Date.now() });
      } catch (e) {
        setError((e as Error).message);
      }
    }
    // Nothing marked: the answers stay, to try again
    if (done.length) setMarks(done);
    setBusy('');
  };

  const got = marks?.reduce((a, m) => a + m.got, 0) ?? 0;
  const max = marks?.reduce((a, m) => a + m.points, 0) ?? 0;
  const q = questions?.[at];

  return (
    <>
      <PageHeader
        title={t.app.mockExam}
        lead={course.shortTitle || course.title}
        actions={questions && !marks ? <span className="kibo-timer">{formatTimerMMSS(left)}</span> : undefined}
      />
      {error && <div className="kibo-error" role="alert">{error}</div>}
      {busy && <p className="kb-caption" role="status">{busy}</p>}
      {!questions && !busy && (
        <section className="kibo-card">
          <p>{fmt(t.exercise.mockIntro, { n: count, min: minutes })}</p>
          <div>
            <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => void start()}>{t.session.start}</button>
          </div>
        </section>
      )}
      {questions && !marks && q && (
        <section className="kibo-card">
          <div className="kibo-filters">
            {questions.map((x, i) => (
              <button key={x.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
                {i + 1}
                {answers[x.id] ? ' ✓' : ''}
              </button>
            ))}
          </div>
          <span className="kb-caption">{fmt(t.exercise.worth, { n: q.points })}</span>
          <RichContent markdown={q.question} />
          {answers[q.id] ? (
            <>
              <p className="kibo-callout kibo-note">{answers[q.id]}</p>
              <div>
                <button type="button" className="kibo-btn" onClick={() => setAnswers(({ [q.id]: _, ...rest }) => rest)}>{t.exercise.redo}</button>
              </div>
            </>
          ) : (
            <Answer
              key={q.id}
              busy={!!busy}
              action={t.common.save}
              onSubmit={(text, pages) => {
                setAnswers((a) => ({ ...a, [q.id]: text }));
                setSheets((s) => ({ ...s, [q.id]: pages }));
                setAt(Math.min(at + 1, questions.length - 1));
              }}
            />
          )}
          <div>
            <button type="button" className="kibo-btn" disabled={!!busy} onClick={() => void finish()}>{t.exercise.mockFinish}</button>
          </div>
        </section>
      )}
      {marks && (
        <section className="kibo-card">
          <h2 className="kb-heading">{fmt(t.exercise.points, { got, points: max })}</h2>
          {marks.map((m) => {
            const i = questions!.findIndex((x) => x.id === m.id);
            return (
              <details key={m.id} className="kibo-disclosure">
                <summary>{i + 1}. {fmt(t.exercise.points, { got: m.got, points: m.points })}</summary>
                <RichContent markdown={questions![i].question} />
                <MarkView mark={m} answer={answers[m.id]} />
              </details>
            );
          })}
        </section>
      )}
    </>
  );
}
