import { useMemo, useState } from 'react';
import { ALL_CHAPTERS } from '../data';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { exerciseKey, quizKey, StudyPersistedState, useStudyStore } from '../store/useStudyStore';
import { Chapter, CourseId, Exercise, QuizQuestion } from '../types/course';
import { isErrorDue, isExerciseDue, isOpenError } from '../utils/mastery';
import { routeToHash } from '../utils/router';
import { sectionForQuestion } from '../utils/sectionQuestions';
import { QuizCard } from './ChapterView';

const PAGE = 10;

interface Errors {
  questions: { key: string; chapter: Chapter; question: QuizQuestion; at: number }[];
  exercises: { key: string; chapter: Chapter; exercise: Exercise; failed: boolean }[];
  /** Answered correctly, to confirm on another day. */
  waiting: number;
}

export function collectErrors(
  state: StudyPersistedState,
  now: number,
  course?: CourseId | 'all',
  chapters: Chapter[] = ALL_CHAPTERS
): Errors {
  const out: Errors = { questions: [], exercises: [], waiting: 0 };
  for (const chapter of chapters) {
    if (course && course !== 'all' && chapter.courseId !== course) continue;
    for (const question of chapter.quiz) {
      const key = quizKey(chapter.courseId, chapter.id, question.id), r = state.quizResults[key];
      if (isErrorDue(r, now)) out.questions.push({ key, chapter, question, at: r.lastAnswered });
      else if (isOpenError(r)) out.waiting++;
    }
    for (const exercise of chapter.exercises) {
      const key = exerciseKey(chapter.courseId, chapter.id, exercise.id), g = state.exerciseGrades[key];
      if (isExerciseDue(g, now)) out.exercises.push({ key, chapter, exercise, failed: g.grade === 'failed' });
    }
  }
  out.questions.sort((a, b) => a.at - b.at);
  out.exercises.sort((a, b) => Number(b.failed) - Number(a.failed));
  return out;
}

export function ErrorsView() {
  const { t } = useI18n();
  const { courses, allChapters, getCourse } = useCourseCatalog();
  const { state, recordQuizAnswer } = useStudyStore();
  const [course, setCourse] = useState<CourseId | 'all'>('all');
  const [round, setRound] = useState(0);
  const live = collectErrors(state, Date.now(), course, allChapters);
  // The list of a round does not move while the student answers.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => live.questions.slice(0, PAGE), [course, round, allChapters]);
  const answered = list.filter((x) => {
    const r = state.quizResults[x.key];
    return Boolean(r && r.lastAnswered !== x.at);
  }).length;
  const code = (ch: Chapter) => `${getCourse(ch.courseId).code} · ${t.common.chapterShort} ${String(ch.num).padStart(2, '0')}`;

  return (
    <div style={{ maxWidth: 800 }}>
      <header style={{ marginBottom: 20 }}>
        <h1 className="page-title">{t.errors.title}</h1>
        <p className="page-lead">
          {t.errors.lead}
        </p>
      </header>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
        <div className="filter-pills" role="group" aria-label={t.errors.courseAria}>
          {(['all', ...courses.map((c) => c.id)] as (CourseId | 'all')[]).map((id) => (
            <button key={id} type="button" className={`filter-pill ${course === id ? 'active' : ''}`} onClick={() => setCourse(id)}>
              {id === 'all' ? t.common.all : getCourse(id).code}
            </button>
          ))}
        </div>
        <span className="mono muted" style={{ fontSize: '0.82rem' }}>
          {fmt(t.errors.counts, { redo: live.questions.length, waiting: live.waiting })}
        </span>
      </div>

      {list.length === 0 ? (
        <div className="empty-state">{t.errors.empty}</div>
      ) : (
        <div className="quiz-list">
          {list.map((x, i) => (
            <div key={`${round}-${x.key}`} data-course={x.chapter.courseId}>
              <a className="err-source mono" href={routeToHash({
                name: 'chapter', courseId: x.chapter.courseId, chapterId: x.chapter.id, tab: 'study',
                section: sectionForQuestion(x.chapter, x.question),
              })}>
                {code(x.chapter)} · {x.chapter.title}
              </a>
              <QuizCard question={x.question} index={i + 1} onGrade={(ok) => recordQuizAnswer(x.chapter.courseId, x.chapter.id, x.question.id, ok)} />
            </div>
          ))}
          {answered > 0 && live.questions.length > 0 && (
            <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => { setRound((r) => r + 1); window.scrollTo({ top: 0 }); }}>
              {fmt(t.errors.nextQuestions, { n: live.questions.length })}
            </button>
          )}
        </div>
      )}

      {live.exercises.length > 0 && (
        <section style={{ marginTop: 36 }}>
          <h2 className="section-heading">{t.errors.exercisesTitle}</h2>
          <div className="rd-list">
            {live.exercises.map((x) => (
              <a key={x.key} className="err-ex" href={routeToHash({ name: 'chapter', courseId: x.chapter.courseId, chapterId: x.chapter.id, tab: 'exercises' })}>
                <span>
                  <span className="mono muted" style={{ display: 'block', fontSize: '0.74rem' }}>{code(x.chapter)}</span>
                  {x.exercise.title}
                </span>
                <span className={`status-tag ${x.failed ? 'bad' : 'warn'}`}>{x.failed ? t.errors.failed : t.errors.withHelp}</span>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
