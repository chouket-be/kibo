import { useEffect, useRef, useState } from 'react';
import { type Lang, useI18n } from '../i18n';
import { ReadingSettings, ThemeMode, useStudyStore } from '../store/useStudyStore';

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="kb-stack kb-tight" role="group" aria-label={label}>
      <span className="kb-caption">{label}</span>
      <div className="kibo-keys">
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onPick(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The size of all the text of the application, here and in the profile. */
export function TextSize() {
  const { t } = useI18n();
  const { state, setReading } = useStudyStore();
  const { size } = state.reading;
  return (
    <div className="kb-row kb-split">
      <span>{t.readingMenu.textSize}</span>
      <div className="kb-row">
        <button type="button" className="kibo-btn" aria-label={t.readingMenu.smallerText} disabled={size <= 85} onClick={() => setReading({ size: Math.max(85, size - 5) })}>A−</button>
        <span className="kb-num">{size}%</span>
        <button type="button" className="kibo-btn" aria-label={t.readingMenu.largerText} disabled={size >= 160} onClick={() => setReading({ size: Math.min(160, size + 5) })}>A+</button>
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
    <div ref={ref} className="kb-reading">
      <button type="button" className="kibo-btn kibo-btn-quiet" aria-expanded={open} aria-label={t.readingMenu.buttonAria} title={t.readingMenu.buttonAria} onClick={() => setOpen((o) => !o)}>
        Aa
      </button>
      {open && (
        <div className="kibo-menu kb-menu" role="dialog" aria-label={t.readingMenu.dialogAria}>
          <Choice<Lang> label={t.common.language} value={lang} options={[['en', 'EN'], ['fr', 'FR']]} onPick={setLang} />
          <TextSize />
          <Choice<ReadingSettings['width']> label={t.readingMenu.lineWidth} value={r.width} options={[['narrow', t.readingMenu.narrow], ['normal', t.readingMenu.normal], ['wide', t.readingMenu.wide]]} onPick={(width) => setReading({ width })} />
          <Choice<ReadingSettings['spacing']> label={t.readingMenu.spacing} value={r.spacing} options={[['compact', t.readingMenu.compact], ['normal', t.readingMenu.normal], ['airy', t.readingMenu.airy]]} onPick={(spacing) => setReading({ spacing })} />
          <Choice label={t.readingMenu.font} value={state.readingFont} options={[['sans', t.readingMenu.sans], ['serif', t.readingMenu.serif]]} onPick={(f) => f !== state.readingFont && toggleReadingFont()} />
          <Choice<ThemeMode> label={t.readingMenu.background} value={state.theme} options={[['light', t.themes.light], ['dark', t.themes.dark], ['system', t.themes.system]]} onPick={setTheme} />
          <Choice label={t.readingMenu.show} value={r.stepped ? 'one' : 'all'} options={[['one', t.readingMenu.oneSection], ['all', t.readingMenu.wholeChapter]]} onPick={(v) => setReading({ stepped: v === 'one' })} />
        </div>
      )}
    </div>
  );
}
