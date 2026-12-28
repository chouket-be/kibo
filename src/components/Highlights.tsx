import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Highlighter, MessageSquarePlus, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n';
import { Highlight, useStudyStore } from '../store/useStudyStore';
import { CourseId } from '../types/course';

/* The text is never changed: the browser paints the passages (CSS Custom Highlight API). */

const SKIP = '.katex-mathml, svg, style, button';

function textNodes(root: Node): { node: Text; start: number }[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const out: { node: Text; start: number }[] = [];
  let at = 0;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    out.push({ node: n, start: at });
    at += n.data.length;
  }
  return out;
}

function offsetsOf(root: Node, range: Range): { start: number; end: number; quote: string } | null {
  const hit = textNodes(root).filter(({ node }) => range.intersectsNode(node));
  if (!hit.length) return null;
  const a = hit[0], b = hit[hit.length - 1];
  let start = a.start + (range.startContainer === a.node ? range.startOffset : 0);
  let end = b.start + (range.endContainer === b.node ? range.endOffset : b.node.data.length);
  const raw = hit.map((x) => x.node.data).join('').slice(start - a.start, end - a.start);
  start += raw.length - raw.trimStart().length;
  end -= raw.length - raw.trimEnd().length;
  return end - start < 2 ? null : { start, end, quote: raw.trim() };
}

/** Finds the passage again, also when the text of the course changed a little. */
function rangeOf(root: Node, h: Highlight): { range: Range; start: number; end: number } | null {
  const nodes = textNodes(root);
  const text = nodes.map((x) => x.node.data).join('');
  let start = h.start;
  if (text.slice(h.start, h.end) !== h.quote) {
    let best = -1;
    for (let i = text.indexOf(h.quote); i >= 0; i = text.indexOf(h.quote, i + 1)) if (best < 0 || Math.abs(i - h.start) < Math.abs(best - h.start)) best = i;
    if (best < 0) return null;
    start = best;
  }
  const end = start + h.quote.length;
  const a = nodes.filter((x) => x.start <= start).pop(), b = nodes.filter((x) => x.start < end).pop();
  if (!a || !b) return null;
  const range = document.createRange();
  range.setStart(a.node, start - a.start);
  range.setEnd(b.node, end - b.start);
  return { range, start, end };
}

/* Several sections share the two painted groups */
const painted = new Map<string, { plain: Range[]; noted: Range[] }>();
function paint() {
  if (!('Highlight' in window) || !('highlights' in CSS)) return;
  const all = [...painted.values()];
  CSS.highlights.set('mark', new window.Highlight(...all.flatMap((x) => x.plain)));
  CSS.highlights.set('mark-note', new window.Highlight(...all.flatMap((x) => x.noted)));
}

type Popup = { x: number; y: number } & (
  | { kind: 'new'; passage: { start: number; end: number; quote: string } }
  | { kind: 'edit'; key: string }
);

export function HighlightArea({ courseId, chapterId, sectionId, children }: { courseId: CourseId; chapterId: string; sectionId: string; children: ReactNode }) {
  const { t } = useI18n();
  const { state, saveHighlight } = useStudyStore();
  const root = useRef<HTMLDivElement>(null);
  const [popup, setPopup] = useState<Popup | null>(null);
  const prefix = `${courseId}:${chapterId}:`;
  const own = Object.entries(state.highlights).filter(([k, h]) => k.startsWith(prefix) && h.sectionId === sectionId);
  const signature = own.map(([k, h]) => k + h.start + (h.note ? 'n' : '')).join();

  useEffect(() => {
    const id = prefix + sectionId;
    const plain: Range[] = [], noted: Range[] = [];
    for (const [, h] of own) {
      const r = root.current && rangeOf(root.current, h);
      if (r) (h.note ? noted : plain).push(r.range);
    }
    painted.set(id, { plain, noted });
    paint();
    return () => {
      painted.delete(id);
      paint();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, prefix, sectionId]);

  const place = (r: DOMRect) => ({ x: Math.min(Math.max(r.left + r.width / 2, 150), window.innerWidth - 150), y: Math.min(r.bottom + 10, window.innerHeight - 70) });

  // A selection inside the section opens the two buttons
  useEffect(() => {
    let timer = 0;
    const onSelect = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const sel = window.getSelection();
        const range = sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0) : null;
        const inside = range && root.current?.contains(range.startContainer) && root.current.contains(range.endContainer);
        const passage = inside ? offsetsOf(root.current!, range) : null;
        if (passage) setPopup({ kind: 'new', passage, ...place(range!.getBoundingClientRect()) });
        else setPopup((p) => (p?.kind === 'new' ? null : p));
      }, 250);
    };
    document.addEventListener('selectionchange', onSelect);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('selectionchange', onSelect);
    };
  }, []);

  useEffect(() => {
    if (!popup) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('.hl-popup')) setPopup(null);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [popup]);

  const onClick = (e: React.MouseEvent) => {
    if (!own.length || !window.getSelection()?.isCollapsed || (e.target as Element).closest('a, button, summary, .hl-popup')) return;
    for (const [key, h] of own) {
      const r = rangeOf(root.current!, h);
      const box = r && [...r.range.getClientRects()].find((b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom);
      if (box) return setPopup({ kind: 'edit', key, ...place(box) });
    }
  };

  const add = useCallback(
    (withNote: boolean) => {
      if (popup?.kind !== 'new') return;
      const key = `${prefix}${Date.now().toString(36)}`;
      saveHighlight(key, { sectionId, ...popup.passage, note: '', at: Date.now() });
      window.getSelection()?.removeAllRanges();
      setPopup(withNote ? { kind: 'edit', key, x: popup.x, y: popup.y } : null);
    },
    [popup, prefix, saveHighlight, sectionId]
  );

  const edited = popup?.kind === 'edit' ? state.highlights[popup.key] : undefined;
  return (
    <div ref={root} onClick={onClick}>
      {children}
      {popup?.kind === 'new' && (
        <div className="hl-popup" style={{ left: popup.x, top: popup.y }} onPointerDown={(e) => e.preventDefault()}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => add(false)}>
            <Highlighter size={14} />
            {t.highlights.highlight}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => add(true)}>
            <MessageSquarePlus size={14} />
            {t.highlights.addNote}
          </button>
        </div>
      )}
      {popup?.kind === 'edit' && edited && (
        <NoteEditor
          key={popup.key}
          x={popup.x}
          y={popup.y}
          note={edited.note}
          onSave={(note) => {
            if (note !== edited.note) saveHighlight(popup.key, { ...edited, note, at: Date.now() });
            setPopup(null);
          }}
          onDelete={() => {
            saveHighlight(popup.key, null);
            setPopup(null);
          }}
        />
      )}
    </div>
  );
}

function NoteEditor({ x, y, note, onSave, onDelete }: { x: number; y: number; note: string; onSave: (note: string) => void; onDelete: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(note);
  return (
    <div className="hl-popup hl-editor" style={{ left: x, top: Math.max(70, Math.min(y, window.innerHeight - 250)) }}>
      <textarea className="quiz-textarea" autoFocus aria-label={t.highlights.noteAria} placeholder={t.highlights.notePlaceholder} value={text} onChange={(e) => setText(e.target.value)} />
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-sm" onClick={() => onSave(text.trim())}>
          {t.common.save}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDelete}>
          <Trash2 size={13} />
          {t.highlights.removeHighlight}
        </button>
      </div>
    </div>
  );
}
