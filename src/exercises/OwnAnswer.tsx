import { useEffect, useState } from 'react';
import { setOnScreen } from '../assistant/screen';
import { Glyph } from '../components/Kibo';
import { post } from '../engine/api';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import type { ExerciseGrade } from '../store/useStudyStore';
import type { Chapter } from '../types/course';
import { Answer } from './Answer';
import { drawn } from './drawn';
import { MarkView } from './MarkView';
import type { Mark } from './types';

/**
 * The answer to an exercise of the course itself: typed, dictated or on pages, marked by the agent against the
 * solution. The mark gives the grade of the exercise and feeds what the agent knows of the student.
 */
export function OwnAnswer({ courseId, chapterId, exercise, helped, onGrade }: {
  courseId: string;
  chapterId: string;
  exercise: Chapter['exercises'][number];
  helped: boolean;
  onGrade: (grade: ExerciseGrade) => void;
}) {
  const { t } = useI18n();
  const { getChapter } = useCourseCatalog();
  const [mark, setMark] = useState<Mark | null>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The assistant knows which exercise is being answered, and only hints until it is marked
  useEffect(() => {
    setOnScreen({ exercise: { id: exercise.id, marked: !!mark } });
    return () => setOnScreen({ exercise: undefined });
  }, [exercise.id, mark]);

  const submit = async (text: string, pages: string[]) => {
    setBusy(true);
    setError('');
    setAnswer(text);
    try {
      const ref = { courseId, chapterId };
      const { id } = await post<{ id: string }>('/api/exercise/own', { ref, chapter: getChapter(courseId, chapterId), exercise: exercise.id, helped });
      const got = await post<Mark>('/api/exercise/submit', { id, answer: text, pages: drawn(text, pages) });
      setMark(got);
      onGrade(got.score < 0.5 ? 'failed' : got.help || got.score < 0.8 ? 'help' : 'alone');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="kb-stack kb-tight">
      {error && <div className="kibo-error" role="alert">{error}</div>}
      {busy && <p className="kb-caption" role="status">{t.exercise.marking}</p>}
      {mark ? (
        <>
          <MarkView mark={mark} answer={answer} />
          <div>
            <button type="button" className="kb-link kb-touch" onClick={() => setMark(null)}>
              <Glyph name="refresh" />
              <span>{t.chapter.tryAgain}</span>
            </button>
          </div>
        </>
      ) : (
        <Answer busy={busy} action={t.exercise.check} onSubmit={(text, pages) => void submit(text, pages)} />
      )}
    </div>
  );
}
