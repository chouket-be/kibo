import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { ProfSim } from '../data/labs';
import { useI18n } from '../i18n';
import { useText } from './LabsTab';

const SAFE_ID_RE = /^[\w-]+$/;

/** HTML simulators served from public/cnp3 and shown in a sandboxed iframe. */
export function ProfSims({ sims }: { sims: ProfSim[] }) {
  const { t } = useI18n();
  const safeSims = sims.filter(([k]) => SAFE_ID_RE.test(k));
  const [id, setId] = useState(safeSims[0]?.[0] ?? '');
  const [height, setHeight] = useState(900);
  const frame = useRef<HTMLIFrameElement>(null);
  const activeId = safeSims.some(([k]) => k === id) ? id : safeSims[0]?.[0] ?? '';
  const active = safeSims.find(([k]) => k === activeId);
  // A sandboxed frame has an opaque origin that the service worker does not control, so the parent
  // fetches bundled self-contained pages (cached offline) and hands them over as srcDoc.
  const html = useText(active?.[2] === 'self-contained' ? `cnp3/${activeId}.html` : null);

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
          <h3 className="serif">{active?.[1]}</h3>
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
        title={active?.[1]}
        src={html === null ? `cnp3/${activeId}.html` : undefined}
        srcDoc={html === null ? undefined : (html ?? '')}
        style={{ height }}
      />
    </div>
  );
}
