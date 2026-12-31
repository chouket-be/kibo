import { useCallback, useEffect, useState } from 'react';
import { Glyph } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { post } from './api';

type Level = -1 | 0 | 1;
const AXES = ['density', 'complexity', 'figures', 'interactivity'] as const;
type Style = Partial<Record<(typeof AXES)[number], Level>>;
interface View {
  style: Style;
  chapters: number;
  /** The restyled text of each section, when there is one. */
  sections: Record<string, string> | null;
  job: { done: number; total: number; error?: string } | null;
}

/** How this chapter is written: the text to show, and the panel that asks for another one. */
export function useTextStyle(courseId: string, chapterId: string, enabled: boolean) {
  const [view, setView] = useState<View | null>(null);
  const ref = { courseId, chapterId };
  const load = useCallback(async () => setView(await post<View>('/api/style', ref)), [courseId, chapterId]);
  useEffect(() => {
    setView(null);
    if (enabled) void load().catch(() => {});
  }, [enabled, load]);
  const running = !!view?.job && !view.job.error;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load().catch(() => {}), 4000);
    return () => window.clearInterval(timer);
  }, [running, load]);
  return {
    view,
    apply: async (style: Style, whole: boolean) => setView(await post<View>('/api/style/apply', { ...ref, whole, style })),
    restore: async () => setView(await post<View>('/api/style/restore', ref)),
  };
}

export function TextStyle({ style, onClose }: { style: ReturnType<typeof useTextStyle>; onClose: () => void }) {
  const { t } = useI18n();
  const view = style.view!;
  const [draft, setDraft] = useState<Style>(view.style);
  const [whole, setWhole] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const usual = AXES.every((a) => !draft[a]);
  const changed = whole || AXES.some((a) => (draft[a] ?? 0) !== (view.style[a] ?? 0)) || (!usual && !view.sections);

  const run = () => style.apply(draft, whole).then(onClose, (e: Error) => setError(e.message));
  const keys = (label: string, options: [string, boolean, () => void][]) => (
    <div className="kb-stack kb-tight" role="group" aria-label={label}>
      <span className="kb-caption">{label}</span>
      <div className="kibo-keys">
        {options.map(([text, pressed, pick]) => (
          <button key={text} type="button" aria-pressed={pressed} onClick={pick}>{text}</button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="kibo-sheet kb-stack">
      {confirm ? (
        <>
          <h3 className="kb-heading">{whole ? fmt(t.style.askAll, { n: view.chapters }) : t.style.askOne}</h3>
          <p>{t.style.cost}</p>
          <p className="kb-caption">{t.style.kept}</p>
          <div className="kb-row">
            <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => void run()}>{t.style.rewrite}</button>
            <button type="button" className="kibo-btn" onClick={() => setConfirm(false)}>
              <Glyph name="back" />
              <span>{t.style.back}</span>
            </button>
          </div>
        </>
      ) : (
        <>
          {keys(t.style.scope, [[t.style.thisChapter, !whole, () => setWhole(false)], [t.style.wholeCourse, whole, () => setWhole(true)]])}
          {AXES.map((axis) => (
            <div key={axis}>
              {keys(t.style[axis], ([-1, 0, 1] as const).map((level) => [level ? t.style[`${axis}${level < 0 ? 'Less' : 'More'}`] : t.style.usual, (draft[axis] ?? 0) === level, () => setDraft((d) => ({ ...d, [axis]: level }))]))}
            </div>
          ))}
          <p className="kb-caption">{usual ? t.style.asWritten : t.style.nothingYet}</p>
          <div className="kb-row">
            {/* Back to usual writes nothing: no need to ask */}
            <button type="button" className="kibo-btn kibo-btn-primary" disabled={!changed} onClick={() => (usual ? void run() : setConfirm(true))}>{t.style.go}</button>
            <button type="button" className="kibo-btn" onClick={onClose}>
              <Glyph name="close" />
              <span>{t.style.close}</span>
            </button>
          </div>
        </>
      )}
      {error && <div className="kibo-error" role="alert">{error}</div>}
    </div>
  );
}
