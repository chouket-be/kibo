import { useEffect, useRef, useState } from 'react';
import { StatusIcon } from '../components/Tiwi';
import { RichContent } from '../components/RichContent';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { post } from './api';
import { engineChanged } from './client';
import { useAction } from './useAction';

interface Verdict { outcome: 'corrected' | 'removed' | 'confirmed'; why: string; source: string; before?: string; after?: string }

/**
 * « Report a mistake » on a card, a quiz question or an exercise of a course the assistant wrote. The screens are only
 * read again once the student has seen the answer: the item would otherwise leave from under it.
 */
export function ReportError({ courseId, chapterId, id, kind, onDone }: {
  courseId: string;
  chapterId: string;
  id: string;
  kind: 'card' | 'quiz' | 'exercise';
  /** The item was corrected or removed, and the student goes on. */
  onDone?: () => void;
}) {
  const { t } = useI18n();
  const { isEngineCourse, engine } = useCourseCatalog();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const action = useAction();
  const changed = useRef(false);
  const tell = () => {
    if (!changed.current) return;
    changed.current = false;
    engineChanged();
  };
  useEffect(() => tell, []);
  // `own-`: typed by the student, unknown to the engine
  if (!engine.connected || !isEngineCourse(courseId) || id.startsWith('own-')) return null;

  const item = { courseId, chapterId, id, kind };
  const done = () => {
    setOpen(false);
    setVerdict(null);
    const was = changed.current;
    tell();
    if (was) onDone?.();
  };
  const check = () =>
    action.run(async () => {
      const got = await post<Verdict>('/api/report', { ...item, note });
      changed.current = got.outcome !== 'confirmed';
      setVerdict(got);
    });
  const remove = () =>
    action.run(async () => {
      await post('/api/report/remove', item);
      changed.current = true;
      setVerdict((v) => v && { ...v, outcome: 'removed' });
    });

  if (!open)
    return (
      <div>
        <button type="button" className="kb-link kb-tap" onClick={() => setOpen(true)}>
          <StatusIcon name="warning" />
          <span>{t.report.open}</span>
        </button>
      </div>
    );
  return (
    <div className="tiwi-sheet kb-stack kb-tight">
      {action.busy ? (
        <p className="kb-caption" role="status">{t.report.checking}</p>
      ) : !verdict ? (
        <>
          <h3 className="kb-heading">{t.report.open}</h3>
          <textarea className="tiwi-input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.report.what} aria-label={t.report.what} />
          <div className="kb-row">
            <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => void check()}>{t.report.check}</button>
            <button type="button" className="kb-link kb-tap" onClick={() => setOpen(false)}>{t.common.cancel}</button>
          </div>
        </>
      ) : (
        <>
          <h3 className="kb-heading">{t.report[verdict.outcome]}</h3>
          {verdict.outcome === 'corrected' && (
            <>
              <p className="kb-caption">{t.report.before}</p>
              <RichContent markdown={verdict.before ?? ''} />
              <p><strong>{t.report.now}</strong></p>
              <RichContent markdown={verdict.after ?? ''} />
            </>
          )}
          {verdict.why && <p>{verdict.why}</p>}
          {verdict.source && <p className="kb-caption">{verdict.source}</p>}
          <div className="kb-row">
            <button type="button" className="tiwi-btn" onClick={done}>{t.report.goOn}</button>
            {verdict.outcome === 'confirmed' && <button type="button" className="kb-link kb-tap" onClick={() => void remove()}>{t.report.removeAnyway}</button>}
          </div>
        </>
      )}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </div>
  );
}
