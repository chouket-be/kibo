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
      <button type="button" className={`icon-btn ${open ? 'active' : ''}`} aria-expanded={open} aria-label="Réglages de lecture" title="Réglages de lecture" onClick={() => setOpen((o) => !o)}>
        <span className="serif" style={{ fontSize: '0.95rem', fontWeight: 600, lineHeight: 1 }}>Aa</span>
      </button>
      {open && (
        <div className="reading-menu" role="dialog" aria-label="Réglages de lecture">
          <div className="rm-row">
            <span>Taille du texte</span>
            <div className="rm-size">
              <button type="button" className="btn btn-secondary btn-sm" aria-label="Texte plus petit" disabled={r.size <= 85} onClick={() => setReading({ size: r.size - 5 })}>A−</button>
              <span className="mono">{r.size}%</span>
              <button type="button" className="btn btn-secondary btn-sm" aria-label="Texte plus grand" disabled={r.size >= 140} onClick={() => setReading({ size: r.size + 5 })}>A+</button>
            </div>
          </div>
          <Choice<ReadingSettings['width']> label="Largeur" value={r.width} options={[['narrow', 'Étroite'], ['normal', 'Normale'], ['wide', 'Large']]} onPick={(width) => setReading({ width })} />
          <Choice<ReadingSettings['spacing']> label="Interligne" value={r.spacing} options={[['compact', 'Serré'], ['normal', 'Normal'], ['airy', 'Aéré']]} onPick={(spacing) => setReading({ spacing })} />
          <Choice label="Police" value={state.readingFont} options={[['sans', 'Sans'], ['serif', 'Serif']]} onPick={(f) => f !== state.readingFont && toggleReadingFont()} />
          <Choice<ThemeMode> label="Fond" value={state.theme} options={[['light', 'Clair'], ['sepia', 'Sépia'], ['dark', 'Sombre'], ['system', 'Auto']]} onPick={setTheme} />
          <Choice label="Afficher" value={r.stepped ? 'one' : 'all'} options={[['one', 'Une section'], ['all', 'Tout le chapitre']]} onPick={(v) => setReading({ stepped: v === 'one' })} />
        </div>
      )}
    </div>
  );
}
