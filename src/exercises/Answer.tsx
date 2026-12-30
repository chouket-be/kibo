import { useState } from 'react';
import { Mic } from '../engine/Mic';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';

/** An answer by keyboard, or dictated. */
export function Answer({ busy, action, onSubmit }: { busy: boolean; action: string; onSubmit: (text: string) => void }) {
  const { t } = useI18n();
  const { engine } = useCourseCatalog();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="kb-stack kb-tight">
      <textarea className="kibo-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={t.exercise.yourAnswer} aria-label={t.exercise.yourAnswer} />
      {error && <div className="kibo-error" role="alert">{error}</div>}
      <div className="kb-row">
        <button type="button" className="kibo-btn kibo-btn-primary" disabled={busy || !text.trim()} onClick={() => onSubmit(text)}>
          {action}
        </button>
        {engine.voice && <Mic onText={(x) => setText((now) => (now ? `${now}\n${x}` : x))} onError={setError} />}
      </div>
    </div>
  );
}
