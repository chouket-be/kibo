import { ReactNode, useEffect, useId, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, StepForward } from 'lucide-react';
import { RichInline } from '../components/RichContent';

export type MetricTone = 'ok' | 'bad' | 'warn';

export function Sim({ title, intro, onReset, children }: { title: string; intro: string; onReset?: () => void; children: ReactNode }) {
  return (
    <div className="sim-panel">
      <div className="sim-head">
        <div>
          <h3 className="serif">{title}</h3>
          <p className="muted"><RichInline text={intro} /></p>
        </div>
        {onReset && <button type="button" className="btn btn-secondary btn-sm" onClick={onReset}><RotateCcw size={14} /> Reset</button>}
      </div>
      {children}
    </div>
  );
}

export function Pick<T extends string | number | boolean>({ label, items, value, onChange }: { label?: string; items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="sim-row" role="group" aria-label={label}>
      {label && <span className="lbl">{label}</span>}
      {items.map(([v, l]) => <button key={String(v)} type="button" aria-pressed={v === value} className={`preset-btn ${v === value ? 'active' : ''}`} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

export const Controls = ({ children }: { children: ReactNode }) => <div className="sim-controls-grid">{children}</div>;

export function Slider({ label, value, min, max, step = 1, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  const id = useId();
  return (
    <div className="sim-control">
      <label htmlFor={id}><span>{label}</span><span className="mono">{fmt ? fmt(value) : value}</span></label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function Metrics({ items }: { items: [string, ReactNode, MetricTone?][] }) {
  return (
    <div className="sim-metrics">
      {items.map(([l, v, tone]) => (
        <div key={l} className="metric-cell" style={tone && { borderColor: `var(--${tone}-border)`, background: `var(--${tone}-soft)` }}>
          <div className="m-label">{l}</div>
          <div className="m-val" style={tone && { color: `var(--${tone})` }}>{v}</div>
        </div>
      ))}
    </div>
  );
}

export const Note = ({ tone, children }: { tone?: MetricTone; children: ReactNode }) => <div className={`sim-note ${tone ?? ''}`} role="status">{children}</div>;

/** Drawing made with figures/draw.ts. */
export function Svg({ w = 600, h, children, label }: { w?: number; h: number; children: string; label: string }) {
  return <div className="sim-scroll"><svg className="sim-svg" style={{ minWidth: 460 }} viewBox={`0 0 ${w} ${Math.ceil(h)}`} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: children }} /></div>;
}

/** Position in a list of steps, with optional automatic play. Returns to 0 when `key` changes. */
export function useStepper(length: number, key: string, ms = 500) {
  const [pos, setPos] = useState({ key, i: 0 });
  const [auto, setAuto] = useState(false);
  const i = pos.key === key ? Math.min(pos.i, Math.max(0, length - 1)) : 0;
  const set = (v: number) => {
    setAuto(false);
    setPos({ key, i: Math.max(0, Math.min(length - 1, v)) });
  };
  if (pos.key !== key) set(0);
  const end = i >= length - 1;
  useEffect(() => {
    if (!auto) return;
    if (end) { setAuto(false); return; }
    const id = setTimeout(() => setPos({ key, i: i + 1 }), ms);
    return () => clearTimeout(id);
  }, [auto, end, i, key, ms]);
  const bar = (
    <div className="sim-row">
      <button type="button" className="btn btn-sm" disabled={end} onClick={() => set(i + 1)}><StepForward size={14} /> Next step</button>
      <button type="button" className="btn btn-secondary btn-sm" disabled={end} onClick={() => setAuto(!auto)}>{auto ? <Pause size={14} /> : <Play size={14} />} {auto ? 'Pause' : 'Play'}</button>
      <button type="button" className="btn btn-secondary btn-sm" disabled={i === 0} onClick={() => set(i - 1)}><SkipBack size={14} /> Back</button>
      <button type="button" className="btn btn-secondary btn-sm" disabled={end} onClick={() => set(length - 1)}>End</button>
      <span className="muted mono" style={{ fontSize: '0.8rem' }}>{i} / {length - 1}</span>
    </div>
  );
  return { i, set, bar, end };
}

/** A question to answer before looking at the result. */
export function Predict({ q, options, answer, why }: { q: string; options: string[]; answer: number; why: string }) {
  const [pick, setPick] = useState<number | null>(null);
  return (
    <div className="predict">
      <p>Predict first: <RichInline text={q} /></p>
      <div className="sim-row">
        {options.map((o, i) => (
          <button key={o} type="button" className="preset-btn" style={pick === null ? undefined : i === answer ? { borderColor: 'var(--ok)', background: 'var(--ok-soft)' } : i === pick ? { borderColor: 'var(--bad)', background: 'var(--bad-soft)' } : undefined} onClick={() => setPick(i)}><RichInline text={o} /></button>
        ))}
      </div>
      {pick !== null && <div role="status"><strong>{pick === answer ? 'Correct. ' : 'Not quite. '}</strong><RichInline text={why} /></div>}
    </div>
  );
}
