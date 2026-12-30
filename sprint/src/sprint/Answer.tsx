import { useState } from 'react';
import { MicButton } from './Inputs';

/** An answer by keyboard, or dictated. */
export function Answer({ busy, onSubmit }: { busy: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="answer">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="Ta réponse" />
      {error && <p className="error">{error}</p>}
      <div className="row">
        <MicButton onText={(t) => setText((x) => `${x}${x ? '\n' : ''}${t}`)} onError={setError} />
        <span className="grow" />
        <button type="button" className="btn" disabled={busy || !text.trim()} onClick={() => onSubmit(text)}>{busy ? 'Correction…' : 'Valider'}</button>
      </div>
    </div>
  );
}
