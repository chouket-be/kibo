import { useState } from 'react';
import { Handoff } from '../assistant/Handoff';
import { Glyph } from '../components/Tiwi';
import { MarkView } from '../exercises/MarkView';
import type { Mark } from '../exercises/types';
import { useI18n } from '../i18n';
import { useStudyStore } from '../store/useStudyStore';
import type { Chapter } from '../types/course';
import { markMessage, readMark } from '../utils/assistantMessages';

/** The student's answer, marked by their assistant: it counts in the progress like a mark given in the app. */
export function MarkByAssistant({ courseId, chapterId, exercise, help }: { courseId: string; chapterId: string; exercise: Chapter['exercises'][number]; help: boolean }) {
  const { lang, t } = useI18n();
  const { recordAttempt } = useStudyStore();
  const [answer, setAnswer] = useState('');
  const [mark, setMark] = useState<Mark | null>(null);
  const take = async (raw: string) => {
    const read = readMark(raw);
    if ('error' in read) return { errors: [read.error] };
    recordAttempt(courseId, chapterId, exercise.id, { score: read.score, help, mistake: read.mistake, at: Date.now() });
    setMark({ ...read, id: exercise.id, got: Math.round(read.score * 10), points: 10, help, sectionId: '', criteria: [], modelAnswer: exercise.solution });
    return null;
  };
  return (
    <details className="tiwi-disclosure">
      <summary>
        <span className="kb-row">
          <Glyph name="assistant" />
          <span>{t.web.mark}</span>
        </span>
      </summary>
      <div className="kb-stack">
        <label className="tiwi-field">
          <span className="tiwi-label">{t.exercise.yourAnswer}</span>
          <textarea className="tiwi-input kb-paste" rows={4} value={answer} onChange={(e) => { setAnswer(e.target.value); setMark(null); }} />
        </label>
        {answer.trim() && !mark && <Handoff message={markMessage(exercise, answer.trim(), lang)} onAnswer={take} />}
        {mark && <MarkView mark={mark} answer={answer} />}
      </div>
    </details>
  );
}
