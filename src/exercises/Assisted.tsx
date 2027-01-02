import { useLearnerCard } from '../store/learner';
import { courseDifficulty } from '../utils/effort';
import { useCallback, useEffect, useState } from 'react';
import { setOnScreen } from '../assistant/screen';
import { ActivityGlyph, Glyph } from '../components/Tiwi';
import { RichContent, RichInline } from '../components/RichContent';
import { post } from '../engine/api';
import { ReportError } from '../engine/ReportError';
import { useI18n } from '../i18n';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { routeToHash } from '../utils/router';
import { daysUntil } from '../utils/examTime';
import type { Chapter, CourseMeta } from '../types/course';
import { Answer } from './Answer';
import { drawn } from './drawn';
import { MarkView } from './MarkView';
import type { Mark, PublicExercise } from './types';

/** Exercises the assistant writes and marks, one at a time, at the level of the student. */
export function Assisted({ course, chapter }: { course: CourseMeta; chapter: Chapter }) {
  const { t, lang } = useI18n();
  const { recordAttempt } = useStudyStore();
  const mastery = usePlan().chapters.find((c) => c.courseId === course.id && c.chapter.id === chapter.id)?.mastery;
  const [ex, setEx] = useState<PublicExercise | null>(null);
  const [mark, setMark] = useState<Mark | null>(null);
  const [answer, setAnswer] = useState('');
  const [pages, setPages] = useState<string[]>([]);
  const [objection, setObjection] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<{ text: string; at?: 'answer' | 'contest' }>();

  const ref = { courseId: course.id, chapterId: chapter.id };
  const difficulty = courseDifficulty(course, useLearnerCard()).level;
  const context = { level: mastery?.level ?? 0, daysLeft: daysUntil(course.exam.dateIso), difficulty };

  const run = async (label: string, job: () => Promise<void>, at?: 'answer' | 'contest') => {
    setBusy(label);
    setError(undefined);
    try {
      await job();
    } catch (e) {
      setError({ text: (e as Error).message, at });
    }
    setBusy('');
  };

  const load = useCallback(
    () =>
      void run(t.exercise.writing, async () => {
        setEx(null);
        setMark(null);
        setObjection('');
        setEx(await post<PublicExercise>('/api/exercise/next', { ref, context }));
      }),
    [course.id, chapter.id]
  );
  useEffect(load, [load]);
  useEffect(() => {
    setOnScreen({ exercise: ex ? { id: ex.id, marked: !!mark } : undefined });
    return () => setOnScreen({ exercise: undefined });
  }, [ex?.id, !!mark]);

  const submit = (text: string, sheets: string[], why?: string) =>
    run(why ? t.exercise.checking : t.exercise.marking, async () => {
      setAnswer(text);
      setPages(sheets);
      const m = await post<Mark>('/api/exercise/submit', { id: ex!.id, answer: text, objection: why, pages: drawn(text, sheets), lang });
      setMark(m);
      recordAttempt(course.id, chapter.id, m.id, { score: m.score, help: m.help, mistake: m.mistake, at: Date.now() });
      void post('/api/exercise/prepare', { ref, context }).catch(() => {});
    }, why ? 'contest' : 'answer');

  const theory = routeToHash({ name: 'chapter', ...ref, tab: 'study', section: mark?.sectionId || undefined });

  return (
    <section className="tiwi-card">
      {error && !error.at && (
        <div className="tiwi-error" role="alert">
          <span>{error.text}</span>
          {/* With a question on screen, its own buttons try again: reloading would erase the answer */}
          {!ex && (
            <div>
              <button type="button" className="tiwi-btn" onClick={load}>
                <Glyph name="refresh" />
                <span>{t.app.workspaceRetry}</span>
              </button>
            </div>
          )}
        </div>
      )}
      {busy && <p className="kb-caption" role="status">{busy}</p>}
      {ex && (
        <>
          <div className="kb-row kb-split">
            <span className="kb-caption">{t.exercise.kind[ex.kind] ?? ex.kind}</span>
            <span className="kb-row">
              <a className="kb-link kb-tap" href={theory}>
                <Glyph name="syllabus" />
                <span>{mark?.sectionId ? t.exercise.readMissed : t.exercise.theory}</span>
              </a>
              {!mark && (
                <>
                  <button
                    type="button"
                    className="kb-link kb-tap"
                    disabled={!!busy}
                    onClick={() =>
                      void run(t.exercise.hinting, async () => {
                        const { hint } = await post<{ hint: string }>('/api/exercise/hint', { id: ex.id });
                        setEx((e) => e && { ...e, hints: [...e.hints, hint] });
                      })
                    }
                  >
                    <ActivityGlyph name="hint" />
                    <span>{t.exercise.hint}</span>
                  </button>
                  <button type="button" className="kb-link kb-tap" disabled={!!busy} onClick={() => void run(t.exercise.writing, async () => post('/api/exercise/skip', { id: ex.id })).then(load)}>
                    <span>{t.exercise.skip}</span>
                    <Glyph name="next" />
                  </button>
                </>
              )}
            </span>
          </div>
          <RichContent markdown={ex.question} />
          {ex.hints.map((h, i) => (
            <p key={i} className="tiwi-callout tiwi-note"><RichInline text={h} /></p>
          ))}
          {!mark ? (
            <Answer key={ex.id} busy={!!busy} action={t.exercise.check} submitError={error?.at === 'answer' ? error.text : undefined} onSubmit={(text, sheets) => void submit(text, sheets)} />
          ) : (
            <>
              <MarkView mark={mark} answer={answer} />
              <div>
                <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={load}>
                  <span>{t.exercise.next}</span>
                  <Glyph name="next" />
                </button>
              </div>
              <details className="tiwi-disclosure">
                <summary>{t.exercise.disagree}</summary>
                {error?.at === 'contest' && <div className="tiwi-error" role="alert">{error.text}</div>}
                <div className="kb-row">
                  <input className="tiwi-input kb-grow" value={objection} onChange={(e) => setObjection(e.target.value)} placeholder={t.exercise.why} aria-label={t.exercise.why} />
                  <button type="button" className="tiwi-btn" disabled={!objection.trim() || !!busy} onClick={() => void submit(answer, pages, objection)}>{t.exercise.contest}</button>
                </div>
              </details>
            </>
          )}
          <ReportError key={`report-${ex.id}`} courseId={course.id} chapterId={chapter.id} id={ex.id} kind="exercise" onDone={load} />
        </>
      )}
    </section>
  );
}
