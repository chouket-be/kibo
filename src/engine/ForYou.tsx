import { useState } from 'react';
import { RichContent } from '../components/RichContent';
import { useI18n } from '../i18n';
import { post } from './api';
import { useLearnerRecords } from './records';

/** A synthesis of the chapter written for this student, on request. */
export function ForYou({ courseId, chapterId }: { courseId: string; chapterId: string }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const records = useLearnerRecords(courseId, chapterId);

  const write = async () => {
    setBusy(true);
    setError('');
    try {
      setText((await post<{ markdown: string }>('/api/summary', { ref: { courseId, chapterId }, learner: records() })).markdown);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="kb-stack kb-tight">
      {text ? (
        <div className="kibo-card">
          <RichContent markdown={text} />
        </div>
      ) : (
        <div>
          <button type="button" className="kibo-btn" disabled={busy} onClick={() => void write()}>
            {busy ? t.assistant.thinking : t.exercise.forYou}
          </button>
        </div>
      )}
      {error && <div className="kibo-error" role="alert">{error}</div>}
    </div>
  );
}
