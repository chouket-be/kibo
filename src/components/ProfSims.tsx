import { useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';

const SAFE_ID_RE = /^[\w-]+$/;

/** Optional external HTML simulators served from public/cnp3 and shown in a sandboxed iframe. */
export function ProfSims({ sims }: { sims: [string, string][] }) {
  const safeSims = sims.filter(([k]) => SAFE_ID_RE.test(k));
  const [id, setId] = useState(safeSims[0]?.[0] ?? '');
  const [height, setHeight] = useState(900);
  const frame = useRef<HTMLIFrameElement>(null);

  if (!safeSims.length || !id) return null;

  const follow = () => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    const measure = () => setHeight(Math.max(420, doc.body.scrollHeight + 48));
    measure();
    new ResizeObserver(measure).observe(doc.body);
  };

  return (
    <div className="sim-panel">
      <div className="sim-head">
        <div>
          <h3 className="serif">External simulators</h3>
          <p className="muted">Embedded interactive simulators served from <code>public/cnp3/</code>.</p>
        </div>
        <a className="btn btn-secondary btn-sm" href={`cnp3/${id}.html`} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={14} /> Full page
        </a>
      </div>
      {safeSims.length > 1 && (
        <div className="sim-row" role="group" aria-label="Simulators">
          {safeSims.map(([k, title]) => (
            <button key={k} type="button" className={`preset-btn ${k === id ? 'active' : ''}`} onClick={() => setId(k)}>
              {title}
            </button>
          ))}
        </div>
      )}
      <iframe
        key={id}
        ref={frame}
        className="prof-frame"
        sandbox="allow-scripts allow-same-origin"
        title={safeSims.find((s) => s[0] === id)?.[1]}
        src={`cnp3/${id}.html`}
        style={{ height }}
        onLoad={follow}
      />
    </div>
  );
}
