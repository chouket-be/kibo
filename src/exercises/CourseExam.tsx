import { useState } from 'react';
import { useI18n } from '../i18n';
import type { CourseMeta } from '../types/course';
import { examInProgress } from '../utils/examInProgress';
import { MockExamView } from '../views/MockExamView';
import { AssistedMock } from './AssistedMock';

/**
 * The assistant's exam, or the questions the course already holds: those need no assistant and no quota.
 */
export function CourseExam({ course }: { course: CourseMeta }) {
  const { t } = useI18n();
  // An exam of the course's questions still running comes back first
  const [own, setOwn] = useState(() => {
    const kept = examInProgress<{ endsAt: number; submittedAt?: number }>('quiz', course.id).load();
    return !!kept && !kept.submittedAt;
  });
  return (
    <>
      {own ? <MockExamView course={course} /> : <AssistedMock course={course} />}
      {course.chapters.some((chapter) => chapter.quiz.length) && (
        <button type="button" className="kb-link kb-tap" onClick={() => setOwn(!own)}>
          {own ? t.mockExam.assistantQuestions : t.mockExam.ownQuestions}
        </button>
      )}
    </>
  );
}
