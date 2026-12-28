import { useEffect, useRef, useState } from 'react';
import { type Lang, useI18n } from '../i18n';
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
  const { lang, setLang, t } = useI18n();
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
      <button type="button" className={`icon-btn ${open ? 'active' : ''}`} aria-expanded={open} aria-label={t.readingMenu.buttonAria} title={t.readingMenu.buttonAria} onClick={() => setOpen((o) => !o)}>
        <span className="serif" style={{ fontSize: '0.95rem', fontWeight: 600, lineHeight: 1 }}>Aa</span>
      </button>
      {open && (
        <div className="reading-menu" role="dialog" aria-label={t.readingMenu.dialogAria}>
          <Choice<Lang> label={t.common.language} value={lang} options={[['en', 'EN'], ['fr', 'FR']]} onPick={setLang} />
          <div className="rm-row">
            <span>{t.readingMenu.textSize}</span>
            <div className="rm-size">
              <button type="button" className="btn btn-secondary btn-sm" aria-label={t.readingMenu.smallerText} disabled={r.size <= 85} onClick={() => setReading({ size: r.size - 5 })}>A−</button>
              <span className="mono">{r.size}%</span>
              <button type="button" className="btn btn-secondary btn-sm" aria-label={t.readingMenu.largerText} disabled={r.size >= 140} onClick={() => setReading({ size: r.size + 5 })}>A+</button>
            </div>
          </div>
          <Choice<ReadingSettings['width']> label={t.readingMenu.lineWidth} value={r.width} options={[['narrow', t.readingMenu.narrow], ['normal', t.readingMenu.normal], ['wide', t.readingMenu.wide]]} onPick={(width) => setReading({ width })} />
          <Choice<ReadingSettings['spacing']> label={t.readingMenu.spacing} value={r.spacing} options={[['compact', t.readingMenu.compact], ['normal', t.readingMenu.normal], ['airy', t.readingMenu.airy]]} onPick={(spacing) => setReading({ spacing })} />
          <Choice label={t.readingMenu.font} value={state.readingFont} options={[['sans', t.readingMenu.sans], ['serif', t.readingMenu.serif]]} onPick={(f) => f !== state.readingFont && toggleReadingFont()} />
          <Choice<ThemeMode> label={t.readingMenu.background} value={state.theme} options={[['light', t.themes.light], ['dark', t.themes.dark], ['sepia', t.themes.sepia], ['nordic', t.themes.nordic], ['system', t.themes.system]]} onPick={setTheme} />
          <Choice label={t.readingMenu.show} value={r.stepped ? 'one' : 'all'} options={[['one', t.readingMenu.oneSection], ['all', t.readingMenu.wholeChapter]]} onPick={(v) => setReading({ stepped: v === 'one' })} />
        </div>
      )}
    </div>
  );
}
