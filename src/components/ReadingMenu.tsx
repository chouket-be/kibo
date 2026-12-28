import { useEffect, useRef, useState } from 'react';
import { ReadingSettings, ThemeMode, useStudyStore } from '../store/useStudyStore';

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="rm-row" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="filter-pills">
        {options.map(([v, text]) => (
          <button key={v} type="button" className={`filter-pill ${value === v ? 'active' : ''}`} aria-pressed={value === v} onClick={() => onPick(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ReadingMenu() {
  const { state, setReading, setTheme, toggleReadingFont } = useStudyStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const r = state.reading;
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className={`icon-btn ${open ? 'active' : ''}`} aria-expanded={open} aria-label="Reading settings" title="Reading settings" onClick={() => setOpen((o) => !o)}>
        <span className="serif" style={{ fontSize: '0.95rem', fontWeight: 600, lineHeight: 1 }}>Aa</span>
      </button>
      {open && (
        <div className="reading-menu" role="dialog" aria-label="Reading settings">
          <div className="rm-row">
            <span>Text size</span>
            <div className="rm-size">
              <button type="button" className="btn btn-secondary btn-sm" aria-label="Smaller text" disabled={r.size <= 85} onClick={() => setReading({ size: r.size - 5 })}>A−</button>
              <span className="mono">{r.size}%</span>
              <button type="button" className="btn btn-secondary btn-sm" aria-label="Larger text" disabled={r.size >= 140} onClick={() => setReading({ size: r.size + 5 })}>A+</button>
            </div>
          </div>
          <Choice<ReadingSettings['width']> label="Line width" value={r.width} options={[['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']]} onPick={(width) => setReading({ width })} />
          <Choice<ReadingSettings['spacing']> label="Spacing" value={r.spacing} options={[['compact', 'Compact'], ['normal', 'Normal'], ['airy', 'Airy']]} onPick={(spacing) => setReading({ spacing })} />
          <Choice label="Font" value={state.readingFont} options={[['sans', 'Sans'], ['serif', 'Serif']]} onPick={(f) => f !== state.readingFont && toggleReadingFont()} />
          <Choice<ThemeMode> label="Background" value={state.theme} options={[['light', 'Chouket'], ['dark', 'Night'], ['sepia', 'Sepia'], ['nordic', 'Nordic'], ['system', 'Auto']]} onPick={setTheme} />
          <Choice label="Show" value={r.stepped ? 'one' : 'all'} options={[['one', 'One section'], ['all', 'Whole chapter']]} onPick={(v) => setReading({ stepped: v === 'one' })} />
        </div>
      )}
    </div>
  );
}
