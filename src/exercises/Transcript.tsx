import { useState } from 'react';
import { Glyph } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { renderLine } from './transcriptLine';

/** A page next to what was read from it. Touch a line to correct it. */
export function Transcript({ ids, texts, onChange, onRemove }: { ids: string[]; texts: string[]; onChange: (texts: string[]) => void; onRemove: (id: string) => void }) {
  const { t } = useI18n();
  const [at, setAt] = useState(0);
  const [plain, setPlain] = useState(false);
  const [editing, setEditing] = useState<{ line: number; value: string } | null>(null);
  const page = Math.min(at, ids.length - 1);
  const text = texts[page] ?? '';
  const lines = text.split('\n');
  const set = (value: string) => onChange(ids.map((_, i) => (i === page ? value : texts[i] ?? '')));
  const commit = () => {
    if (!editing) return;
    set(lines.map((l, i) => (i === editing.line ? editing.value : l)).join('\n'));
    setEditing(null);
  };
  const go = (to: number) => {
    commit();
    setAt(to);
  };

  return (
    <div className="kb-stack kb-tight">
      {ids.length > 1 && (
        <div className="kb-row">
          <button type="button" className="kibo-btn" disabled={page === 0} onClick={() => go(page - 1)}>
            <Glyph name="prev" />
            <span>{t.pages.previous}</span>
          </button>
          <span className="kb-caption">{fmt(t.pages.page, { i: page + 1, n: ids.length })}</span>
          <button type="button" className="kibo-btn" disabled={page === ids.length - 1} onClick={() => go(page + 1)}>
            <span>{t.pages.next}</span>
            <Glyph name="next" />
          </button>
        </div>
      )}
      <div className="kb-transcript">
        <a className="kb-reading-page" href={`/api/pages/image/${ids[page]}`} target="_blank" rel="noreferrer">
          <img src={`/api/pages/image/${ids[page]}`} alt={t.pages.yours} />
        </a>
        <div className="kb-reading-text">
          {plain ? (
            <textarea className="kibo-input" rows={12} value={text} onChange={(e) => set(e.target.value)} aria-label={t.pages.asText} />
          ) : (
            lines.map((line, i) => {
              if (editing?.line === i)
                return (
                  <input
                    key={i} className="kibo-input" autoFocus value={editing.value} aria-label={t.pages.correct}
                    onChange={(e) => setEditing({ line: i, value: e.target.value })}
                    onBlur={commit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commit();
                      if (e.key === 'Escape') setEditing(null);
                    }}
                  />
                );
              const { html, kind, indent } = renderLine(line);
              return (
                <button
                  key={i} type="button" className={`kb-line ${kind}`} style={{ paddingLeft: `${indent * 0.5 + 0.4}em` }}
                  onClick={() => setEditing({ line: i, value: line })}
                  dangerouslySetInnerHTML={{ __html: html || '&nbsp;' }}
                />
              );
            })
          )}
        </div>
      </div>
      <p className="kb-caption">{t.pages.check}</p>
      <div className="kb-row">
        <button type="button" className="kb-link kb-tap" onClick={() => { commit(); setPlain((v) => !v); }}>{plain ? t.pages.formatted : t.pages.asText}</button>
        <button type="button" className="kb-link kb-tap" onClick={() => { setEditing(null); onRemove(ids[page]); }}>
          <Glyph name="delete" />
          <span>{t.pages.remove}</span>
        </button>
      </div>
    </div>
  );
}
