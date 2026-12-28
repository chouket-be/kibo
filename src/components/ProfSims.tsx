import { useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';

/** Prof. Bonaventure's simulators, served from public/cnp3 and shown in a frame that follows their height. */
export function ProfSims({ sims }: { sims: [string, string][] }) {
  const [id, setId] = useState(sims[0][0]);
  const [height, setHeight] = useState(900);
  const frame = useRef<HTMLIFrameElement>(null);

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
          <h3 className="serif">Professor's simulators</h3>
          <p className="muted">
            By Prof. Bonaventure (<a href="https://github.com/obonaventure/cnp3-javascript" target="_blank" rel="noreferrer">cnp3-javascript</a>), given for the preparation of the oral exam.
          </p>
        </div>
        <a className="btn btn-secondary btn-sm" href={`cnp3/${id}.html`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Full page</a>
      </div>
      {sims.length > 1 && (
        <div className="sim-row" role="group" aria-label="Simulators">
          {sims.map(([k, title]) => <button key={k} type="button" className={`preset-btn ${k === id ? 'active' : ''}`} onClick={() => setId(k)}>{title}</button>)}
        </div>
      )}
      <iframe key={id} ref={frame} className="prof-frame" title={sims.find((s) => s[0] === id)?.[1]} src={`cnp3/${id}.html`} style={{ height }} onLoad={follow} />
    </div>
  );
}
