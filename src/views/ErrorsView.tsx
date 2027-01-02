import { useEffect, useMemo, useState } from 'react';
import { Chip, Glyph, PageHeader } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useActiveCourses } from '../store/useActiveCourses';
import { useStudyStore } from '../store/useStudyStore';
import { Chapter, CourseId } from '../types/course';
import { dueDay } from '../utils/dueLabel';
import { collectErrors } from '../utils/errors';
import { routeToHash } from '../utils/router';
import { sectionForQuestion } from '../utils/sectionQuestions';
import { ItemActions } from '../components/ItemActions';
import { QuizCard } from './ChapterView';
import { ReviewTabs } from './ReviewTabs';

const PAGE = 10;

export function ErrorsView() {
  const { t } = useI18n();
  const { courses, allChapters, getCourse } = useCourseCatalog();
  const { state, progressKey, recordQuizAnswer } = useStudyStore();
  const { chapters: activeChapters } = useActiveCourses();
  const [course, setCourse] = useState<CourseId | 'all'>('all');
  const [round, setRound] = useState(0);
  // "All" holds the active courses; a past one is read through its own button.
  const live = collectErrors(state, Date.now(), course, course === 'all' ? activeChapters : allChapters);
  // The list of a round does not move while the student answers. It is made again when their progress is loaded.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => live.questions.slice(0, PAGE), [course, round, allChapters, activeChapters, progressKey]);
  const answered = list.filter((x) => {
    const r = state.quizResults[x.key];
    return Boolean(r && r.lastAnswered !== x.at);
  }).length;
  const code = (ch: Chapter) => `${getCourse(ch.courseId).code} · ${t.common.chapterShort} ${String(ch.num).padStart(2, '0')}`;
  const { nextAt } = live;
  const [, setDue] = useState(0);
  // The header follows the clock.
  useEffect(() => {
    if (!nextAt) return;
    const timer = window.setTimeout(() => setDue(nextAt), nextAt - Date.now() + 500);
    return () => window.clearTimeout(timer);
  }, [nextAt]);
  // An empty list is made again as soon as a question falls due, whatever rendered the screen (the timer may have slept).
  // A list with questions is left alone: none moves under the student.
  const stale = !list.length && live.questions.length > 0;
  useEffect(() => {
    if (stale) setRound((r) => r + 1);
  }, [stale]);
  const nextLabel = nextAt && fmt(
    { today: t.errors.nextToday, tomorrow: t.errors.nextTomorrow, later: t.errors.nextOn }[dueDay(nextAt, Date.now())],
    {
      time: new Date(nextAt).toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' }),
      date: new Date(nextAt).toLocaleDateString(t.locale, { day: 'numeric', month: 'long' }),
    }
  );

  return (
    <>
      <PageHeader title={t.nav.review} tabs={<ReviewTabs current="errors" />} />

      <div className="kb-row kb-split kb-measure">
        <div className="tiwi-filters" role="group" aria-label={t.errors.courseAria}>
          {(['all', ...courses.map((c) => c.id)] as (CourseId | 'all')[]).map((id) => (
            <button key={id} type="button" aria-pressed={course === id} onClick={() => setCourse(id)}>
              {id === 'all' ? t.common.all : getCourse(id).code}
            </button>
          ))}
        </div>
        <span className="kb-caption">
          {fmt(t.errors.counts, { redo: live.questions.length, waiting: live.waiting })}
          {nextLabel && ` · ${nextLabel}`}
        </span>
      </div>

      {list.length === 0 ? (
        <div className="tiwi-empty kb-measure">{t.errors.empty}</div>
      ) : (
        <div className="kb-stack kb-measure">
          {list.map((x, i) => (
            <div className="kb-stack kb-tight" key={`${round}-${x.key}`} data-course={x.chapter.courseId}>
              <a className="kb-link kb-tap kb-caption" href={routeToHash({
                name: 'chapter', courseId: x.chapter.courseId, chapterId: x.chapter.id, tab: 'study',
                section: sectionForQuestion(x.chapter, x.question),
              })}>
                {code(x.chapter)} · {x.chapter.title}
              </a>
              <QuizCard question={x.question} index={i + 1} report={<ItemActions courseId={x.chapter.courseId} chapterId={x.chapter.id} id={x.question.id} kind="quiz" />} onGrade={(ok) => recordQuizAnswer(x.chapter.courseId, x.chapter.id, x.question.id, ok)} />
            </div>
          ))}
          {answered > 0 && live.questions.length > 0 && (
            <div>
              <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => { setRound((r) => r + 1); window.scrollTo({ top: 0 }); }}>
                <span>{fmt(t.errors.nextQuestions, { n: live.questions.length })}</span>
                <Glyph name="next" />
              </button>
            </div>
          )}
        </div>
      )}

      {live.exercises.length > 0 && (
        <section className="kb-stack kb-measure">
          <h2 className="kb-heading">{t.errors.exercisesTitle}</h2>
          <ul className="tiwi-course-list">
            {live.exercises.map((x) => (
              <li key={x.key} className="tiwi-entry" data-course={x.chapter.courseId}>
                <div className="tiwi-entry-body">
                  <span className="kb-caption">{code(x.chapter)}</span>
                  <a className="tiwi-entry-link" href={routeToHash({ name: 'chapter', courseId: x.chapter.courseId, chapterId: x.chapter.id, tab: 'exercises' })}>
                    {x.exercise.title}
                  </a>
                </div>
                <div className="tiwi-entry-actions">
                  <Chip tone={x.failed ? 'err' : 'warn'} icon={x.failed ? 'error' : 'revisit'}>
                    {x.failed ? t.errors.failed : t.errors.withHelp}
                  </Chip>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
