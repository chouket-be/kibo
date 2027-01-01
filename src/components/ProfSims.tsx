import { useEffect, useRef, useState } from 'react';
import standaloneActivitiesCss from '../styles/tiwi/activities-standalone.css?inline';
import type { ProfSim } from '../data/labs';
import { frameSandbox } from '../utils/frameSandbox';
import { useI18n } from '../i18n';
import { useStudyStore } from '../store/useStudyStore';
import { useText } from './LabsTab';

const SAFE_ID_RE = /^[\w-]+$/;

/**
 * A sandboxed page cannot load the stylesheets of the app: they travel inside it, with the theme of the app.
 * They come first, so that the rules of the page win.
 */
function themed(html: string, theme: string) {
  return html
    .replace('<html', () => (theme === 'system' ? '<html' : `<html data-cq-theme="${theme}"`))
    .replace('<head>', () => `<head><style>${standaloneActivitiesCss}</style>`);
}

/** HTML simulators served from public/cnp3 and shown in a sandboxed iframe. */
export function ProfSims({ sims }: { sims: ProfSim[] }) {
  const { t } = useI18n();
  const { state } = useStudyStore();
  const safeSims = sims.filter(([k]) => SAFE_ID_RE.test(k));
  const [id, setId] = useState(safeSims[0]?.[0] ?? '');
  const [height, setHeight] = useState(900);
  const frame = useRef<HTMLIFrameElement>(null);
  const activeId = safeSims.some(([k]) => k === id) ? id : safeSims[0]?.[0] ?? '';
  const active = safeSims.find(([k]) => k === activeId);
  // A sandboxed frame has an opaque origin that the service worker does not control, so the parent
  // fetches bundled self-contained pages (cached offline) and hands them over as srcDoc.
  const html = useText(active?.[2] === 'self-contained' ? `cnp3/${activeId}.html` : null);

  const sandbox = frameSandbox(html ?? null);
  // A page without scripts cannot say its height: it is read from here, again when a part opens or the screen turns
  const watch = useRef<ResizeObserver | null>(null);
  const measure = () => {
    watch.current?.disconnect();
    const body = sandbox === 'allow-same-origin' ? frame.current?.contentDocument?.body : null;
    if (!body) return;
    watch.current = new ResizeObserver(() => setHeight(Math.min(8000, Math.max(320, Math.ceil(body.getBoundingClientRect().height)))));
    watch.current.observe(body);
  };
  useEffect(() => () => watch.current?.disconnect(), []);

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
          <h3>{active?.[1]}</h3>
        </div>
        <a className="kb-link kb-touch" href={`cnp3/${activeId}.html`} target="_blank" rel="noopener noreferrer">
          {t.profSims.fullPage}
        </a>
      </div>
      {safeSims.length > 1 && (
        <div className="sim-row" role="group" aria-label={t.profSims.groupAria}>
          {safeSims.map(([k, title]) => (
            <button key={k} type="button" aria-pressed={k === activeId} onClick={() => setId(k)}>
              {title}
            </button>
          ))}
        </div>
      )}
      <iframe
        key={activeId}
        ref={frame}
        className="kb-frame"
        sandbox={sandbox}
        onLoad={measure}
        title={active?.[1]}
        src={html === null ? `cnp3/${activeId}.html` : undefined}
        srcDoc={html === null ? undefined : themed(html ?? '', state.theme)}
        style={{ height }}
      />
    </div>
  );
}
