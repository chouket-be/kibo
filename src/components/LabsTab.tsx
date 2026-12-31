import { useEffect, useMemo, useState } from 'react';
import { Lab } from '../data/labs';
import { useI18n } from '../i18n';
import { Chip, Glyph } from './Kibo';
import { RichContent, RichInline } from './RichContent';
import { ServiceLogo } from './ServiceLogo';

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
  const code = <pre className="kibo-code"><code>{cell.s}</code></pre>;
  const outputs = cell.o?.map((o, i) => {
    if (o.img) {
      const isSafeImg = !/^[a-z]+:/i.test(o.img) && !o.img.includes('..') && !o.img.startsWith('/');
      return isSafeImg ? <div key={i} className="kibo-notebook-media"><img src={`labs/${o.img}`} alt={t.labs.plotAlt} loading="lazy" /></div> : null;
    }
    return <pre key={i} className="kibo-notebook-out">{o.text}</pre>;
  });
  if (cell.k === 'plot') return <div className="kibo-notebook-cell">{outputs}<details className="kibo-disclosure"><summary>{t.labs.plotCode}</summary>{code}</details></div>;
  if (cell.fold) return <details className="kibo-disclosure"><summary>{cell.fold}</summary>{code}{outputs}</details>;
  return (
    <div className="kibo-notebook-cell">
      {cell.k === 'todo' && <div><Chip tone="warn" icon="todo">{t.labs.toComplete}</Chip></div>}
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
    <div className="kb-stack">
      <div className="lab-head">
        <div>
          <h2 className="kb-heading">{lab.title}</h2>
          <p>{lab.goal}</p>
        </div>
      </div>
      <div className="kb-row">
        {hasSafeId && (
          <button type="button" className="kibo-btn kibo-btn-primary" disabled={download === 'pending'} onClick={downloadNotebook}>
            <Glyph name="download" />
            <span>{t.labs.downloadNotebook}</span>
          </button>
        )}
        {download === 'failed' && <span className="kibo-error" role="alert">{t.labs.downloadError}</span>}
        {hasColab && (
          <a
            className="kb-link kb-touch"
            href={`https://colab.research.google.com/drive/${lab.colab}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ServiceLogo name="colab" />
            <span>{t.labs.profOriginal}</span>
          </a>
        )}
      </div>
      <div className="kibo-takeaway">
        <strong>{t.labs.whatToRemember}</strong>
        <ul>{lab.takeaways.map((k) => <li key={k}><RichInline text={k} /></li>)}</ul>
      </div>
      {raw === undefined && <p className="kibo-page-lead">{t.labs.loading}</p>}
      {(raw === null || (raw !== undefined && !cells)) && <div className="kibo-error">{t.labs.loadError}</div>}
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
          {safeLabs.map((l) => <button key={l.id} type="button" aria-pressed={l.id === lab.id} onClick={() => setId(l.id)}>{l.title}</button>)}
        </div>
      )}
      <LabView key={lab.id} lab={lab} />
    </div>
  );
}
