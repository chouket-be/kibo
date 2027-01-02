import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Glyph } from '../components/Tiwi';
import { PdfButton } from '../components/PdfButton';
import { RichContent } from '../components/RichContent';
import { printDocument } from '../utils/printDocument';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { post } from './api';
import { useLearnerRecords } from './records';
import { Regenerate } from './Regenerate';

/**
 * A synthesis of the chapter written for this student, on request, read in a window over the page. It stays loaded
 * once closed, so it opens again at the same line; each opening asks the engine whether it is still up to date.
 */
export function ForYou({ courseId, chapterId, title, kicker, className = 'tiwi-btn' }: { courseId: string; chapterId: string; title: string; kicker: string; className?: string }) {
  const { t, lang } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const records = useLearnerRecords(courseId, chapterId);
  const { engine, getCourse, getChapter, isEngineCourse } = useCourseCatalog();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const line = useRef(0);
  const request = useRef(0);

  const open = () => {
    dialog.current?.showModal();
    if (body.current) body.current.scrollTop = line.current;
    if (engine.connected && !busy) void write();
  };
  // Read before the window closes: a closed one has no position
  const close = () => {
    line.current = body.current?.scrollTop ?? 0;
    dialog.current?.close();
  };

  const ask = (how: { force?: boolean; passive?: boolean; kept?: boolean }) => {
    // The engine holds the text of the courses it prepared only
    const own = isEngineCourse(courseId) ? {} : { course: getCourse(courseId), chapter: getChapter(courseId, chapterId) };
    return post<{ markdown: string }>('/api/summary', { ref: { courseId, chapterId }, learner: how.kept ? undefined : records(), ...own, ...how });
  };

  // A stale summary is refreshed in the background only while the assistant is signed in.
  useEffect(() => {
    const current = request.current;
    let live = true;
    void ask(engine.connected ? { passive: true } : { kept: true }).then(({ markdown }) => {
      if (live && current === request.current) setText((previous) => engine.connected && !markdown ? previous : markdown);
    }).catch(() => {});
    return () => { live = false; };
  }, [courseId, chapterId, engine.connected]);

  const write = async (force = false) => {
    if (!engine.connected) return;
    request.current++;
    setBusy(true);
    setError('');
    try {
      setText((await ask({ force })).markdown);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  if (!engine.connected && !text) return null;
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={open}>
        <Glyph name="assistant" />
        <span>{t.exercise.forYou}</span>
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="tiwi-dialog kb-reader"
          aria-label={`${t.paper.summary} : ${title}`}
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          // A click beside the window lands on the dialog itself
          onClick={(e) => e.target === e.currentTarget && close()}
        >
          <div className="kb-reader-head">
            <h2 className="kb-heading">{title}</h2>
            <button type="button" className="kb-link kb-tap" onClick={close}>{t.common.close}</button>
          </div>
          <div ref={body} className="kb-reader-body kb-stack">
            {engine.connected && busy && <p className="kb-caption" role="status">{t.usage.writing}</p>}
            {engine.connected && error && (
              <>
                <div className="tiwi-error" role="alert">{error}</div>
                <div><button type="button" className="tiwi-btn" onClick={() => void write()}>{t.chapter.tryAgain}</button></div>
              </>
            )}
            {text && (
              <>
                <RichContent markdown={text} />
                <div className="kb-row">
                  <PdfButton name={`${title} - ${t.paper.summary}`} label={t.paper.summary} className="kb-link kb-tap" icon={<Glyph name="sheet" />} build={() => printDocument([{ kicker, title, sections: [{ markdown: text }] }], lang, t.paper)} />
                  {engine.connected && <Regenerate label={t.usage.summary} body={t.usage.summaryBody} kind="summary" disabled={busy} onConfirm={() => void write(true)} />}
                </div>
              </>
            )}
          </div>
        </dialog>,
        document.body
      )}
    </>
  );
}
