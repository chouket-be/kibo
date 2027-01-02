import { useEffect, useRef, useState } from 'react';
import { Glyph, StatusIcon } from '../components/Tiwi';
import { ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { post } from './api';
import { engineChanged } from './client';
import { useAction } from './useAction';
import { usePoll } from './usePoll';

interface Status {
  id: 'gemini' | 'chatgpt' | 'claude';
  running: 'install' | 'signin' | null;
  url: string | null;
  needsCode: boolean;
  error: string | null;
  installed: boolean;
  signedIn: boolean;
  plan?: 'free' | 'api' | null;
}

const AGENTS = [
  { id: 'gemini', name: 'Gemini', company: 'Google' },
  { id: 'chatgpt', name: 'ChatGPT', company: 'OpenAI' },
  { id: 'claude', name: 'Claude', company: 'Anthropic' },
] as const;

/** The choice of an assistant and the connection to its provider. */
export function Agent({ onReady }: { onReady?: () => void }) {
  const { t } = useI18n();
  const [s, refresh] = usePoll<Status>('/api/setup', 3000);
  const action = useAction();
  const [code, setCode] = useState('');
  const call = (path: string, body: unknown = {}) => void action.run(async () => { await post(path, body); refresh(); });
  // One click: the sign-in follows the installation by itself
  const wanted = useRef(false);
  useEffect(() => {
    if (!wanted.current || !s?.installed || s.signedIn || s.running) return;
    wanted.current = false;
    call('/api/setup/signin');
  }, [s]);
  // The rest of Tiwi shows or hides what needs an assistant
  useEffect(() => {
    if (s) engineChanged();
  }, [s?.signedIn]);

  if (!s) return <p className="kb-caption" role="status">{t.assistant.thinking}</p>;
  const { name, company } = AGENTS.find((a) => a.id === s.id) ?? AGENTS[0];

  return (
    <div className="kb-stack">
      <div className="kb-stack kb-tight" role="radiogroup" aria-label={t.start.assistant}>
        {AGENTS.map((a) => (
          <label key={a.id} className="tiwi-card kb-row">
            <input type="radio" name="agent" checked={a.id === s.id} disabled={action.busy || !!s.running} onChange={() => { wanted.current = false; call('/api/settings', { agent: a.id }); }} />
            <ServiceLogo name={a.id} />
            <strong>{a.name}</strong>
            <span className="kb-caption">{t.start.needs[a.id]}</span>
          </label>
        ))}
      </div>
      {s.id === 'claude' && <p className="kb-caption">{t.start.claudeWarning}</p>}
      {s.signedIn ? (
        <p role="status" className="kb-row">
          <StatusIcon name="corrected" />
          <span>{fmt(t.start.connected, { name })}</span>
        </p>
      ) : s.running === 'install' ? (
        <p className="kb-caption" role="status">{fmt(t.start.installing, { name })}</p>
      ) : (
        <div>
          <button
            type="button"
            className="tiwi-btn tiwi-btn-primary"
            onClick={() => {
              wanted.current = !s.installed;
              call(s.installed ? '/api/setup/signin' : '/api/setup/install');
            }}
          >
            <ServiceLogo name={s.id} />
            <span>{fmt(t.start.connect, { name })}</span>
          </button>
        </div>
      )}
      {s.running === 'signin' && (
        <>
          <p>{fmt(t.start.signingIn, { company })}</p>
          {s.url && <a className="kb-link kb-tap" href={s.url} target="_blank" rel="noreferrer">{t.start.openPage}</a>}
          {s.needsCode && (
            <form className="kb-row" onSubmit={(e) => { e.preventDefault(); call('/api/setup/code', { code }); }}>
              <input className="tiwi-input kb-grow" required value={code} onChange={(e) => setCode(e.target.value)} placeholder={fmt(t.start.code, { company })} aria-label={fmt(t.start.code, { company })} />
              <button type="submit" className="tiwi-btn">{t.common.save}</button>
            </form>
          )}
        </>
      )}
      {s.signedIn && s.plan && (
        <>
          <p className="kb-caption">{s.plan === 'free' ? t.start.freePlan : t.start.billed}</p>
          {s.id !== 'gemini' && (
            <div>
              <button type="button" className="tiwi-btn" onClick={() => call('/api/settings', { agent: 'gemini' })}>
                <ServiceLogo name="gemini" />
                <span>{t.start.useGemini}</span>
              </button>
            </div>
          )}
        </>
      )}
      {s.signedIn && onReady && (
        <div>
          <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={onReady}>
            <span>{t.start.next}</span>
            <Glyph name="next" />
          </button>
        </div>
      )}
      {(action.error || s.error) && <div className="tiwi-error" role="alert">{s.error ?? action.error}</div>}
    </div>
  );
}
