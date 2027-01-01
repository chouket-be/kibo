import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityGlyph } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { post } from './api';
import { useLearnerRecords } from './records';

type Rating = 'clear' | 'dense' | 'basic' | 'analogies';
interface Status {
  stage: 'idle' | 'writing' | 'speaking' | 'error' | string;
  latest?: { id: string; level: number; band: string; feedback?: Rating };
  level: number;
  band: string;
  minutes: number;
  chars: number;
  credits: number | null;
  error?: string;
}

/** The spoken summary of a chapter. Nothing is generated without a click. */
export function Listen({ courseId, chapterId }: { courseId: string; chapterId: string }) {
  const { t } = useI18n();
  const [s, setS] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Held aside: the progress changes without asking for the status again
  const read = useLearnerRecords(courseId, chapterId);
  const records = useRef(read);
  records.current = read;
  const load = useCallback(
    () => post<Status>('/api/audio/status', { ref: { courseId, chapterId }, learner: records.current() }).then(setS).catch((e: Error) => setError(e.message)),
    [courseId, chapterId]
  );
  useEffect(() => {
    void load();
  }, [load]);
  const running = s?.stage === 'writing' || s?.stage === 'speaking';
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(id);
  }, [running, load]);

  if (!s) return error ? <div className="tiwi-error" role="alert">{error}</div> : null;
  const { latest } = s;

  const make = async () => {
    setBusy(true);
    setError('');
    try {
      setS(await post<Status>('/api/audio', { ref: { courseId, chapterId }, learner: records.current() }));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="kb-stack kb-tight">
      {latest && (
        <>
          <audio key={latest.id} controls preload="metadata" src={`/api/audio/file/${latest.id}`} />
          <div className="tiwi-filters">
            {(['clear', 'dense', 'basic', 'analogies'] as Rating[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={latest.feedback === id}
                onClick={() => void post('/api/audio/feedback', { id: latest.id, rating: id }).then(load).catch((e: Error) => setError(e.message))}
              >
                {t.exercise.rating[id]}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="kb-row">
        <button type="button" className="tiwi-btn" disabled={busy || running} onClick={() => void make()}>
          {!running && <ActivityGlyph name="play" />}
          <span>{running ? t.exercise.recording : latest ? t.exercise.newVersion : t.exercise.listen}</span>
        </button>
        <span className="kb-caption">
          {fmt(t.exercise.cost, { min: s.minutes, chars: s.chars.toLocaleString(t.locale) })}
          {s.credits === null ? '' : ` ${fmt(t.exercise.credits, { n: s.credits.toLocaleString(t.locale) })}`}
        </span>
      </div>
      {(error || s.error) && <div className="tiwi-error" role="alert">{error || s.error}</div>}
    </div>
  );
}
