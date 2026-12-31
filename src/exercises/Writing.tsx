import { useRef, useState } from 'react';
import { Glyph } from '../components/Kibo';
import { get, post, sendFile } from '../engine/api';
import { fmt, useI18n } from '../i18n';

interface Status { sheet: { id: number; text: string } | null; scores: number[] }

/** Two texts to copy by hand, for a better reading. Never required. */
export function Writing() {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const send = async (photo: File) => {
    setBusy(true);
    setError('');
    try {
      const { pages } = await sendFile<{ pages?: string[] }>(`/api/pages/add?name=${encodeURIComponent(photo.name)}`, photo);
      if (!pages?.length) throw new Error(t.pages.photoNeeded);
      setStatus((await post<{ status: Status }>('/api/writing/sheet', { pages })).status);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <details className="kibo-disclosure" onToggle={(e) => e.currentTarget.open && !status && void get<Status>('/api/writing').then(setStatus).catch((x: Error) => setError(x.message))}>
      <summary>{t.pages.writing}</summary>
      <div className="kb-stack kb-tight">
        {status?.scores.map((score, i) => (
          <p key={i} className="kb-caption">{fmt(t.pages.score, { i: i + 1, percent: Math.floor(score * 100) })}</p>
        ))}
        {status?.sheet && (
          <>
            <p>{t.pages.copy}</p>
            <p className="kibo-callout kibo-note kb-sheet">{status.sheet.text}</p>
            <div className="kb-row">
              <button type="button" className="kibo-btn" disabled={busy} onClick={() => file.current?.click()}>
                <Glyph name="upload" />
                <span>{t.pages.photo}</span>
              </button>
              {busy && <span className="kb-caption" role="status">{t.pages.reading}</span>}
            </div>
            <input ref={file} type="file" hidden accept="image/png,image/jpeg,application/pdf" onChange={(e) => { const [f] = e.target.files ?? []; if (f) void send(f); e.target.value = ''; }} />
          </>
        )}
        {status && !status.sheet && <p>{t.pages.learned}</p>}
        {error && <div className="kibo-error" role="alert">{error}</div>}
      </div>
    </details>
  );
}
