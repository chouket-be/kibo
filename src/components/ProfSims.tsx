import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useI18n } from '../i18n';

const SAFE_ID_RE = /^[\w-]+$/;

/** Optional external HTML simulators served from public/cnp3 and shown in a sandboxed iframe. */
export function ProfSims({ sims }: { sims: [string, string][] }) {
  const { t } = useI18n();
  const safeSims = sims.filter(([k]) => SAFE_ID_RE.test(k));
  const [id, setId] = useState(safeSims[0]?.[0] ?? '');
  const [height, setHeight] = useState(900);
  const frame = useRef<HTMLIFrameElement>(null);
  const activeId = safeSims.some(([k]) => k === id) ? id : safeSims[0]?.[0] ?? '';

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: unknown; height?: unknown } | null;
      if (!data || typeof data !== 'object' || data.type !== 'atelier-resize') return;
      if (typeof data.height !== 'number' || !Number.isFinite(data.height)) return;
      setHeight(Math.min(4000, Math.max(320, Math.round(data.height))));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!safeSims.length || !activeId) return null;

  return (
    <div className="sim-panel">
      <div className="sim-head">
        <div>
          <h3 className="serif">{t.profSims.title}</h3>
          <p className="muted">{t.profSims.subtitlePrefix} <code>public/cnp3/</code>.</p>
        </div>
        <a className="btn btn-secondary btn-sm" href={`cnp3/${activeId}.html`} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={14} /> {t.profSims.fullPage}
        </a>
      </div>
      {safeSims.length > 1 && (
        <div className="sim-row" role="group" aria-label={t.profSims.groupAria}>
          {safeSims.map(([k, title]) => (
            <button key={k} type="button" className={`preset-btn ${k === activeId ? 'active' : ''}`} onClick={() => setId(k)}>
              {title}
            </button>
          ))}
        </div>
      )}
      <iframe
        key={activeId}
        ref={frame}
        className="prof-frame"
        sandbox="allow-scripts"
        title={safeSims.find((s) => s[0] === activeId)?.[1]}
        src={`cnp3/${activeId}.html`}
        style={{ height }}
      />
    </div>
  );
}
