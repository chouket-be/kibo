import { useEffect, useRef, useState } from 'react';
import { Glyph } from '../components/Tiwi';
import { useI18n } from '../i18n';
import { useStudyStore } from '../store/useStudyStore';
import { Chapter } from '../types/course';
import { routeToHash } from '../utils/router';

/** The sheet of a chapter: free notes, then the highlighted passages in the order of the text. */
export function NotesTab({ chapter }: { chapter: Chapter }) {
  const { t } = useI18n();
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

  const mine = Object.entries(state.highlights)
    .filter(([k]) => k.startsWith(`${chapterKey}:`))
    .sort(([, a], [, b]) => a.start - b.start);
  // A chapter written again may have renamed a section: its highlights stay on the sheet
  const groups = [
    ...chapter.sections.map((sec) => ({ sec: { id: sec.id, title: sec.title }, items: mine.filter(([, h]) => h.sectionId === sec.id) })),
    { sec: { id: '', title: t.notes.formerSection }, items: mine.filter(([, h]) => !chapter.sections.some((s) => s.id === h.sectionId)) },
  ].filter((g) => g.items.length);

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
    <div className="kb-stack kb-narrow">
      <div className="tiwi-field">
        <div className="kb-row kb-split">
          <label className="tiwi-label" htmlFor="chapter-note">{t.notes.myNotesLabel}</label>
          <button type="button" className="tiwi-btn" disabled={!text.trim() && !groups.length} onClick={() => void copy()}>
            <Glyph name="copy" />
            <span>{copied ? t.notes.copied : t.notes.copySheet}</span>
          </button>
        </div>
        <textarea id="chapter-note" className="tiwi-input kb-textarea" placeholder={t.notes.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
        <span className="kb-caption">{text === saved ? t.common.saved : t.common.saving}</span>
      </div>

      <h2 className="kb-heading">{t.notes.highlightedPassages}</h2>
      {!groups.length && <div className="tiwi-empty">{t.notes.empty}</div>}
      {groups.map(({ sec, items }) => (
        <section key={sec.id} className="kb-stack">
          <h3 className="kb-nav-text">
            {sec.id ? <a className="kb-link" href={routeToHash({ name: 'chapter', courseId: chapter.courseId, chapterId: chapter.id, tab: 'study', section: sec.id })}>{sec.title}</a> : sec.title}
          </h3>
          {items.map(([key, h]) => (
            <div key={key} className="tiwi-card">
              <blockquote className="kb-quote"><mark className="tiwi-highlight">{h.quote}</mark></blockquote>
              {h.note && <p className="tiwi-annotation kb-note">{h.note}</p>}
              <div>
                <button type="button" className="kb-link kb-touch" aria-label={t.notes.removeAria} onClick={() => saveHighlight(key, null)}>
                  <Glyph name="delete" />
                  <span>{t.common.remove}</span>
                </button>
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
