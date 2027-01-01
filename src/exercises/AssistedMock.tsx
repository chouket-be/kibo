import { useEffect, useRef, useState } from 'react';
import { ActivityGlyph, Glyph, PageHeader, StatusIcon } from '../components/Tiwi';
import { RichContent } from '../components/RichContent';
import { post } from '../engine/api';
import { fmt, useI18n } from '../i18n';
import { useStudyStore } from '../store/useStudyStore';
import type { CourseMeta } from '../types/course';
import { examInProgress } from '../utils/examInProgress';
import { formatTimerMMSS } from '../utils/examTime';
import { Answer, type Draft } from './Answer';
import { drawn } from './drawn';
import { MarkView } from './MarkView';
import type { Mark, PublicExercise } from './types';

const durationOf = (label: string) => {
  const h = label.match(/(\d+) ?h(?: ?(\d+))?/);
  return h ? Number(h[1]) * 60 + Number(h[2] ?? 0) : Number.parseInt(label, 10) || 120;
};

/** What is kept of an exam being taken, so that leaving the screen does not throw the questions away. */
interface Kept {
  questions: PublicExercise[];
  since: number;
  answers: Record<string, string>;
  sheets: Record<string, string[]>;
  drafts: Record<string, Draft>;
  visited: number[];
  at: number;
}

/** A mock exam with new questions, written and marked by the assistant. */
export function AssistedMock({ course }: { course: CourseMeta }) {
  const { t } = useI18n();
  const { recordAttempt } = useStudyStore();
  // As long as the real exam, one question every twelve minutes
  const minutes = Math.max(30, durationOf(course.exam.durationLabel));
  const count = Math.min(14, Math.max(5, Math.round(minutes / 12)));
  const store = examInProgress<Kept>('assisted', course.id);
  const [kept] = useState(() => store.load());
  const [questions, setQuestions] = useState<PublicExercise[] | null>(kept?.questions ?? null);
  const [since, setSince] = useState(kept?.since ?? 0);
  const [answers, setAnswers] = useState<Record<string, string>>(kept?.answers ?? {});
  const [sheets, setSheets] = useState<Record<string, string[]>>(kept?.sheets ?? {});
  const [marks, setMarks] = useState<Mark[] | null>(null);
  // Kept while the student moves between questions, and marked even when never saved
  const drafts = useRef<Record<string, Draft>>(kept?.drafts ?? {});
  const [visited, setVisited] = useState<number[]>(kept?.visited ?? [0]);
  const [at, setAt] = useState(kept?.at ?? 0);
  const [left, setLeft] = useState(kept ? Math.max(0, Math.round((kept.since + minutes * 60_000 - Date.now()) / 1000)) : minutes * 60);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!questions || marks) return;
    const end = since + minutes * 60_000;
    const id = window.setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(id);
  }, [since, !!marks]);

  const keep = () => {
    if (questions && !marks) store.save({ questions, since, answers, sheets, drafts: drafts.current, visited, at });
  };
  useEffect(() => {
    if (marks) store.clear();
    else keep();
  });

  const abandon = () => {
    if (!window.confirm(t.mockExam.abandonConfirm)) return;
    store.clear();
    drafts.current = {};
    setQuestions(null);
    setAnswers({});
    setSheets({});
    setVisited([0]);
    setAt(0);
  };

  const start = async () => {
    setBusy(fmt(t.exercise.mockWriting, { n: count }));
    setError('');
    try {
      const chapterIds = course.chapters.map((c) => c.id).sort(() => Math.random() - 0.5);
      const r = await post<{ questions: PublicExercise[] }>('/api/mock', { courseId: course.id, chapterIds, count });
      const now = Date.now();
      // Kept at once: the student may have left while the questions were being written
      store.save({ questions: r.questions, since: now, answers: {}, sheets: {}, drafts: {}, visited: [0], at: 0 });
      setLeft(minutes * 60);
      setQuestions(r.questions);
      setSince(now);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy('');
  };

  const go = (i: number) => {
    setAt(i);
    setVisited((v) => (v.includes(i) ? v : [...v, i]));
  };

  const answerOf = (id: string) => answers[id] ?? drafts.current[id]?.text ?? '';

  /** Marks every question not marked yet: the first time all of them, then those that failed. */
  const finish = async () => {
    const unread = questions!.findIndex((q) => !answers[q.id] && drafts.current[q.id]?.unread);
    if (!marks && unread >= 0) {
      go(unread);
      return setError(fmt(t.exercise.mockUnread, { n: unread + 1 }));
    }
    const done: Mark[] = [...(marks ?? [])];
    setError('');
    for (const [i, q] of questions!.entries()) {
      if (done.some((m) => m.id === q.id)) continue;
      setBusy(fmt(t.exercise.mockMarking, { i: i + 1, n: questions!.length }));
      const text = answerOf(q.id);
      try {
        const m = await post<Mark>('/api/exercise/submit', { id: q.id, answer: text || '-', pages: drawn(text, answers[q.id] ? sheets[q.id] ?? [] : drafts.current[q.id]?.pages ?? []) });
        done.push(m);
        recordAttempt(q.courseId, q.chapterId, m.id, { score: m.score, help: false, mistake: m.mistake, at: Date.now() });
      } catch (e) {
        setError((e as Error).message);
      }
    }
    // Cleared here too: the student may have left while it was being marked
    if (done.length === questions!.length) store.clear();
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
        actions={questions && !marks ? <span className="tiwi-timer-row tiwi-timer"><Glyph name="timer" />{formatTimerMMSS(left)}</span> : undefined}
      />
      {error && <div className="tiwi-error" role="alert">{error}</div>}
      {busy && <p className="kb-caption" role="status">{busy}</p>}
      {!questions && !busy && (
        <section className="tiwi-card">
          <p>{fmt(t.exercise.mockIntro, { n: count, min: minutes })}</p>
          <div>
            <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => void start()}>
              <ActivityGlyph name="play" />
              <span>{t.session.start}</span>
            </button>
          </div>
        </section>
      )}
      {questions && !marks && q && (
        <section className="tiwi-card">
          <div className="tiwi-filters">
            {questions.map((x, i) => (
              <button key={x.id} type="button" aria-pressed={i === at} onClick={() => go(i)}>
                {i + 1}
                {answers[x.id] && <StatusIcon name="corrected" />}
              </button>
            ))}
          </div>
          <span className="kb-caption">{fmt(t.exercise.worth, { n: q.points })}</span>
          <RichContent markdown={q.question} />
          {answers[q.id] && (
            <>
              <p className="tiwi-callout tiwi-note">{answers[q.id]}</p>
              <div>
                <button type="button" className="tiwi-btn" onClick={() => setAnswers(({ [q.id]: _, ...rest }) => rest)}>
                  <Glyph name="refresh" />
                  <span>{t.exercise.redo}</span>
                </button>
              </div>
            </>
          )}
          {/* Every question opened stays in place, hidden: what is typed or added there is not lost */}
          {visited.map((i) => {
            const x = questions[i];
            const shown = i === at && !answers[x.id];
            return (
              <div key={x.id} hidden={!shown}>
                <Answer
                  busy={!!busy}
                  active={shown}
                  action={t.common.save}
                  initial={drafts.current[x.id]}
                  onDraft={(draft) => {
                    drafts.current[x.id] = draft;
                    keep();
                  }}
                  onSubmit={(text, pages) => {
                    setAnswers((a) => ({ ...a, [x.id]: text }));
                    setSheets((s) => ({ ...s, [x.id]: pages }));
                    go(Math.min(i + 1, questions.length - 1));
                  }}
                />
              </div>
            );
          })}
          <div className="kb-row">
            <button type="button" className="tiwi-btn" disabled={!!busy} onClick={() => void finish()}>{t.exercise.mockFinish}</button>
            <button type="button" className="kb-link kb-tap" disabled={!!busy} onClick={abandon}>{t.mockExam.abandon}</button>
          </div>
        </section>
      )}
      {marks && (
        <section className="tiwi-card">
          <h2 className="kb-heading">{fmt(t.exercise.points, { got, points: max })}</h2>
          {marks.length < questions!.length && (
            <div className="kb-row">
              <span>{fmt(t.exercise.mockUnmarked, { n: questions!.length - marks.length })}</span>
              <button type="button" className="tiwi-btn" disabled={!!busy} onClick={() => void finish()}>
                <Glyph name="refresh" />
                <span>{t.app.workspaceRetry}</span>
              </button>
            </div>
          )}
          {marks.map((m) => {
            const i = questions!.findIndex((x) => x.id === m.id);
            return (
              <details key={m.id} className="tiwi-disclosure">
                <summary>{i + 1}. {fmt(t.exercise.points, { got: m.got, points: m.points })}</summary>
                <RichContent markdown={questions![i].question} />
                <MarkView mark={m} answer={answerOf(m.id)} />
              </details>
            );
          })}
        </section>
      )}
    </>
  );
}
