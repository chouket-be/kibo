import { sessionMinutes } from '../utils/effort';
import { ActivityGlyph, Glyph, PageHeader } from '../components/Tiwi';
import { News } from '../engine/News';
import { fmt, useI18n } from '../i18n';
import { planSession } from '../session/steps';
import { useCourseCatalog } from '../store/courseStore';
import { useActiveCourses } from '../store/useActiveCourses';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import type { StudyPurpose } from '../types/schedule';
import { isSessionOver, nextExam } from '../utils/examStatus';
import { routeToHash } from '../utils/router';
import { formatLongDate, getTodayDateStr } from '../utils/scheduleEngine';
import { studyTarget } from '../utils/studyDay';
import { EmptyHub } from './EmptyHub';
import { SessionOverCard } from './SessionOverCard';

/** Today: the session to do, what comes after, and what is new. */
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function HubView() {
  const { t } = useI18n();
  const { courses, allChapters, termConfig, getCourse, getChapter, isSample, engine, isEngineCourse } = useCourseCatalog();
  const { active, chapters: activeChapters } = useActiveCourses();
  const { state, getDueCardKeys, getNewCardKeys } = useStudyStore();
  const studyPlan = usePlan();
  const plan = studyPlan.days;
  if (!courses.length) return <>{engine.present && <News />}<EmptyHub /></>;

  const now = new Date();
  const todayStr = getTodayDateStr(now);
  const clock = now.toTimeString().slice(0, 5);
  // Before the period, the first planned day stands for today.
  const todayPlan = plan.find((d) => d.date === todayStr) ?? plan[0];
  const notStarted = todayStr < termConfig.period.start;
  const sessions = (todayPlan?.blocks ?? []).filter(
    (b) => b.kind === 'study' && b.courseId && !b.done && !b.missed && (notStarted || (todayPlan.date === todayStr && b.end > clock))
  );
  const [first, ...later] = sessions;

  const dueCount = getDueCardKeys(activeChapters).length;
  const newCount = getNewCardKeys(activeChapters).length;
  const over = isSessionOver(courses, termConfig.period, now);

  // Without a planned session: where the student was, else the first chapter.
  const resumable = active.length ? activeChapters : allChapters;
  const visited = resumable.find((c) => c.courseId === state.lastVisited?.courseId && c.id === state.lastVisited?.chapterId);
  const chapter = (first?.chapterId ? getChapter(first.courseId!, first.chapterId) : undefined) ?? (first ? undefined : visited ?? resumable[0]);
  const course = first ? getCourse(first.courseId!) : chapter && getCourse(chapter.courseId);
  const purpose: StudyPurpose = first?.purpose ?? 'learn';

  // The plan's chapter carries the effort this student needs
  const planned = chapter && (studyPlan.chapters.find((c) => c.courseId === chapter.courseId && c.chapter.id === chapter.id)?.chapter ?? chapter);
  const length = planned && sessionMinutes(planned, planSession(planned, purpose, state, now.getTime(), engine.connected && isEngineCourse(planned.courseId) && !planned.handWritten));
  const slot = first && toMinutes(first.end) - toMinutes(first.start);

  const start = () => {
    if (!chapter) return;
    window.location.hash = routeToHash({ name: 'work', courseId: chapter.courseId, chapterId: chapter.id, purpose, ...(first ? { date: todayPlan.date } : {}) });
  };

  return (
    <>
      <PageHeader title={t.common.today} lead={new Intl.DateTimeFormat(t.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(now)} />

      {isSample && (
        <div className="tiwi-sync-strip">
          <span>{t.hub.sampleNotice}</span>
          <a className="kb-link" href="#/import">
            <Glyph name="import" />
            <span>{t.hub.sampleImport}</span>
          </a>
        </div>
      )}

      {over ? (
        <SessionOverCard ahead={nextExam(courses, now)} />
      ) : (
        <section className="tiwi-home-primary" aria-label={t.hub.todayScheduleAria}>
          {course ? (
            <>
              <div className="kb-stack" style={{ gap: 'var(--cq-space-2)' }}>
                <div className="kb-caption">
                  {course.code}
                  {first && notStarted && todayPlan ? ` · ${formatLongDate(todayPlan.date, t.locale)}` : ''}
                </div>
                <h2 className="tiwi-page-title">{first?.title ?? chapter?.title}</h2>
                {first?.adaptiveReason && <p className="tiwi-page-lead">{first.adaptiveReason}</p>}
                <div className="kb-stack kb-tight">
                  {first && (
                    <div>{t.session.slot} <span className="kb-num">{first.start}–{first.end}</span></div>
                  )}
                  {length && (
                    <div>
                      {t.session.effort} <span className="kb-num">{fmt(t.profile.minutes, { n: length })}</span>
                      {slot && length > slot ? <span className="kb-caption"> · {fmt(t.difficulty.overSlot, { n: slot })}</span> : null}
                    </div>
                  )}
                </div>
              </div>
              <div className="kb-row">
                {chapter ? (
                  <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={start}>
                    <ActivityGlyph name="play" />
                    <span>{t.session.start}</span>
                  </button>
                ) : (
                  <a className="tiwi-btn tiwi-btn-primary" href={routeToHash({ name: 'course', courseId: course.id })}>{t.schedule.openCourseSyllabus}</a>
                )}
                <a className="kb-link kb-tap" href="#/courses">{t.session.other}</a>
              </div>
            </>
          ) : (
            <>
              <h2 className="tiwi-page-title">{t.session.done}</h2>
              <div><a className="tiwi-btn" href="#/courses">{t.session.other}</a></div>
            </>
          )}
        </section>
      )}

      {!over && later.length > 0 && (
        <section className="kb-stack">
          <h2 className="kb-heading">{t.session.later}</h2>
          <ul className="tiwi-course-list">
            {later.map((b) => (
              <li key={b.id} data-course={b.courseId}>
                <a className="kb-course-name" href={studyTarget(b, getCourse(b.courseId!), todayPlan.date).href}>{b.title}</a>
                <span className="kb-num kb-caption">{b.start}–{b.end}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {engine.present && <News />}

      {(dueCount > 0 || newCount > 0) && (
        <div className="tiwi-sync-strip">
          <a className="kb-link kb-row" href="#/review">
            <Glyph name="flashcards" />
            {dueCount > 0
              ? `${t.hub.reviewCards} · ${fmt(t.hub.dueCount, { n: dueCount })}`
              : fmt(newCount === 1 ? t.hub.newCardsOne : t.hub.newCards, { n: newCount })}
          </a>
        </div>
      )}
    </>
  );
}
