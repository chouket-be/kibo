import { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { Lab } from '../data/labs';
import { useI18n } from '../i18n';
import { RichContent, RichInline } from './RichContent';

interface Cell { t: 'md' | 'code'; s: string; o?: { img?: string; text?: string }[]; fold?: string; k?: 'setup' | 'data' | 'fold' | 'todo' | 'solution' | 'plot' }

const SAFE_ID_RE = /^[\w-]+$/;

export function useText(url: string | null): string | null | undefined {
  const [state, setState] = useState<{ url: string | null; text?: string | null }>({ url: null });
  useEffect(() => {
    if (!url) return;
    let live = true;
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => live && setState({ url, text }), () => live && setState({ url, text: null }));
    return () => { live = false; };
  }, [url]);
  if (!url) return null;
  return state.url === url ? state.text : undefined;
}

function NotebookCell({ cell }: { cell: Cell }) {
  const { t } = useI18n();
  if (cell.t === 'md') return <RichContent markdown={cell.s} />;
  const code = <pre className="nb-code"><code>{cell.s}</code></pre>;
  const outputs = cell.o?.map((o, i) => {
    if (o.img) {
      const isSafeImg = !/^[a-z]+:/i.test(o.img) && !o.img.includes('..') && !o.img.startsWith('/');
      return isSafeImg ? <img key={i} className="nb-img" src={`labs/${o.img}`} alt={t.labs.plotAlt} loading="lazy" /> : null;
    }
    return <pre key={i} className="nb-out">{o.text}</pre>;
  });
  if (cell.k === 'plot') return <div className="nb-cell">{outputs}<details className="nb-plot"><summary>{t.labs.plotCode}</summary>{code}</details></div>;
  if (cell.fold) return <details className={`nb-fold ${cell.k ?? ''}`}><summary>{cell.fold}</summary>{code}{outputs}</details>;
  return (
    <div className="nb-cell">
      {cell.k === 'todo' && <p className="nb-todo">{t.labs.toComplete}</p>}
      {code}
      {outputs}
    </div>
  );
}

function LabView({ lab }: { lab: Lab }) {
  const { t } = useI18n();
  const hasSafeId = SAFE_ID_RE.test(lab.id);
  const raw = useText(hasSafeId ? `labs/${lab.id}.json` : null);
  const cells = useMemo<Cell[] | null>(() => {
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Cell[]) : null;
    } catch {
      return null;
    }
  }, [raw]);
  const hasColab = Boolean(lab.colab && SAFE_ID_RE.test(lab.colab));
  const [download, setDownload] = useState<'idle' | 'pending' | 'failed'>('idle');
  const downloadNotebook = async () => {
    setDownload('pending');
    try {
      // Chrome can bypass the service worker for a direct download link.
      const response = await fetch(`labs/${lab.id}.ipynb`);
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
        setDownload('failed');
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `${lab.id}.ipynb`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownload('idle');
    } catch {
      setDownload('failed');
    }
  };

  return (
    <div>
      <div className="lab-head">
        <h2 className="serif">{lab.title}</h2>
        <p>{lab.goal}</p>
        <div className="sim-row">
          {hasSafeId && (
            <button type="button" className="btn btn-sm" disabled={download === 'pending'} onClick={downloadNotebook}>
              <Download size={14} /> {t.labs.downloadNotebook}
            </button>
          )}
          {download === 'failed' && <span role="alert">{t.labs.downloadError}</span>}
          {hasColab && (
            <a
              className="btn btn-secondary btn-sm"
              href={`https://colab.research.google.com/drive/${lab.colab}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} /> {t.labs.profOriginal}
            </a>
          )}
        </div>
        <div className="keypoints-box">
          <strong>{t.labs.whatToRemember}</strong>
          <ul>{lab.takeaways.map((k) => <li key={k}><RichInline text={k} /></li>)}</ul>
        </div>
      </div>
      {raw === undefined && <p className="muted">{t.labs.loading}</p>}
      {(raw === null || (raw !== undefined && !cells)) && <div className="empty-state">{t.labs.loadError}</div>}
      {cells?.map((c, i) => <NotebookCell key={i} cell={c} />)}
    </div>
  );
}

export function LabsTab({ labs }: { labs: Lab[] }) {
  const { t } = useI18n();
  const safeLabs = labs.filter((l) => SAFE_ID_RE.test(l.id));
  const [id, setId] = useState(safeLabs[0]?.id ?? '');
  if (!safeLabs.length) return null;
  const lab = safeLabs.find((l) => l.id === id) ?? safeLabs[0];
  return (
    <div className="lab">
      {safeLabs.length > 1 && (
        <div className="sim-row" role="group" aria-label={t.labs.groupAria}>
          {safeLabs.map((l) => <button key={l.id} type="button" className={`preset-btn ${l.id === lab.id ? 'active' : ''}`} onClick={() => setId(l.id)}>{l.title}</button>)}
        </div>
      )}
      <LabView key={lab.id} lab={lab} />
    </div>
  );
}
