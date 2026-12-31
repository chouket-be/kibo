import { useState } from 'react';
import { Glyph } from '../components/Kibo';
import { PdfButton } from '../components/PdfButton';
import { RichContent } from '../components/RichContent';
import { printDocument } from '../utils/printDocument';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { post } from './api';
import { useLearnerRecords } from './records';

/** A synthesis of the chapter written for this student, on request. */
export function ForYou({ courseId, chapterId, title, kicker }: { courseId: string; chapterId: string; title: string; kicker: string }) {
  const { t, lang } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const records = useLearnerRecords(courseId, chapterId);
  const { getCourse, getChapter, isEngineCourse } = useCourseCatalog();

  const write = async () => {
    setBusy(true);
    setError('');
    try {
      // The engine holds the text of the courses it prepared only
      const own = isEngineCourse(courseId) ? {} : { course: getCourse(courseId), chapter: getChapter(courseId, chapterId) };
      setText((await post<{ markdown: string }>('/api/summary', { ref: { courseId, chapterId }, learner: records(), ...own })).markdown);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="kb-stack kb-tight">
      {text ? (
        <>
          <div className="kibo-card">
            <RichContent markdown={text} />
          </div>
          <div className="kb-row">
            <PdfButton name={`${title} - ${t.paper.summary}`} label={t.paper.summary} className="kb-link kb-tap" icon={<Glyph name="sheet" />} build={() => printDocument([{ kicker, title, sections: [{ markdown: text }] }], lang, t.paper)} />
          </div>
        </>
      ) : (
        <div>
          <button type="button" className="kibo-btn" disabled={busy} onClick={() => void write()}>
            <Glyph name="assistant" />
            <span>{busy ? t.assistant.thinking : t.exercise.forYou}</span>
          </button>
        </div>
      )}
      {error && <div className="kibo-error" role="alert">{error}</div>}
    </div>
  );
}
