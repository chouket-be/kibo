import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import { useStudyStore } from '../store/useStudyStore';
import { Chapter } from '../types/course';
import { routeToHash } from '../utils/router';

/** The sheet of a chapter: free notes, then the highlighted passages in the order of the text. */
export function NotesTab({ chapter }: { chapter: Chapter }) {
  const { state, saveChapterNote, saveHighlight } = useStudyStore();
  const chapterKey = `${chapter.courseId}:${chapter.id}`;
  const saved = state.chapterNotes[chapterKey]?.text ?? '';
  const [text, setText] = useState(saved);
  const [copied, setCopied] = useState(false);
  const draft = useRef({ text, saved });
  draft.current = { text, saved };

  // Saved when the typing stops, and when the page changes
  useEffect(() => {
    if (text === saved) return;
    const id = window.setTimeout(() => saveChapterNote(chapterKey, text), 700);
    return () => window.clearTimeout(id);
  }, [text, saved, chapterKey, saveChapterNote]);
  useEffect(
    () => () => {
      if (draft.current.text !== draft.current.saved) saveChapterNote(chapterKey, draft.current.text);
    },
    [chapterKey, saveChapterNote]
  );
  // A newer version came from another device, and nothing is being typed here
  const lastSaved = useRef(saved);
  useEffect(() => {
    if (draft.current.text === lastSaved.current) setText(saved);
    lastSaved.current = saved;
  }, [saved]);

  const groups = chapter.sections
    .map((sec) => ({
      sec,
      items: Object.entries(state.highlights)
        .filter(([k, h]) => k.startsWith(`${chapterKey}:`) && h.sectionId === sec.id)
        .sort(([, a], [, b]) => a.start - b.start),
    }))
    .filter((g) => g.items.length);

  const copy = async () => {
    const parts = [`# ${chapter.title}`, text.trim(), ...groups.map((g) => [`## ${g.sec.title}`, ...g.items.map(([, h]) => `> ${h.quote}${h.note ? `\n\n${h.note}` : ''}`)].join('\n\n'))];
    try {
      await navigator.clipboard.writeText(parts.filter(Boolean).join('\n\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // the browser refused the clipboard
    }
  };

  return (
    <div className="notes-tab">
      <div className="notes-head">
        <label htmlFor="chapter-note" className="panel-label" style={{ margin: 0 }}>
          My notes on this chapter
        </label>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!text.trim() && !groups.length} onClick={() => void copy()}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy the sheet'}
        </button>
      </div>
      <textarea id="chapter-note" className="quiz-textarea" style={{ minHeight: 170 }} placeholder="Summary in your own words, questions to ask, formulas to remember…" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="muted" style={{ fontSize: '0.76rem' }}>{text === saved ? 'Saved' : 'Saving…'}</div>

      <h2 className="section-heading" style={{ marginTop: 28 }}>Highlighted passages</h2>
      {!groups.length && <div className="empty-state">Select a passage in the Study tab to highlight it or to add a note. It will appear here.</div>}
      {groups.map(({ sec, items }) => (
        <section key={sec.id} style={{ marginBottom: 26 }}>
          <h3 className="notes-section">
            <a href={routeToHash({ name: 'chapter', courseId: chapter.courseId, chapterId: chapter.id, tab: 'study', section: sec.id })}>{sec.title}</a>
          </h3>
          {items.map(([key, h]) => (
            <div key={key} className="notes-item">
              <div>
                <blockquote>{h.quote}</blockquote>
                {h.note && <p>{h.note}</p>}
              </div>
              <button type="button" className="icon-btn" aria-label="Remove this highlight" title="Remove" onClick={() => saveHighlight(key, null)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
