import type { ReactNode } from 'react';
import { Glyph } from '../components/Tiwi';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useActiveCourses } from '../store/useActiveCourses';
import { usePlan } from '../store/usePlan';
import type { CourseMeta } from '../types/course';
import { formatCountdown } from '../utils/examTime';
import { levelLabel } from '../utils/mastery';
import { routeToHash } from '../utils/router';
import { isTbaExamDate } from '../utils/scheduleEngine';

/** Courses of the home: those still to pass first, the past exams folded away. */
export function HubCourses({ titled = true, children }: { titled?: boolean; children?: ReactNode }) {
  const { t } = useI18n();
  const { termConfig, engine, isSample } = useCourseCatalog();
  const found = useActiveCourses();
  // Where the assistant prepares courses, the sample has no place among the student's
  const hidden = engine.present && isSample;
  const active = hidden ? [] : found.active;
  const past = hidden ? [] : found.past;
  const studyPlan = usePlan();
  const countdownLabels = {
    tba: t.common.tba,
    daysLeft: t.common.daysLeft,
    tomorrow: t.common.tomorrow,
    today: t.common.today,
    done: t.common.done,
  };

  const row = (course: CourseMeta, isPast: boolean) => {
    const outside = !isTbaExamDate(course.exam.dateIso) && course.exam.dateIso.slice(0, 10) > termConfig.period.end;
    return (
      <li key={course.id} data-course={course.id}>
        <div className="kb-stack" style={{ gap: 'var(--cq-space-2)' }}>
          <a className="kb-course-name" href={routeToHash({ name: 'course', courseId: course.id })}>
            {course.shortTitle || course.title}
          </a>
          {isPast ? null : outside ? (
            <span className="kb-caption">{t.hub.outsidePeriod}</span>
          ) : (
            <div className="tiwi-segments" aria-hidden="true">
              {course.plannedChapters.map((pc) => {
                const m = studyPlan.chapters.find((x) => x.courseId === course.id && x.chapter.id === pc.id)?.mastery;
                const cls = m ? levelLabel(m, t.mastery).cls : '';
                const state = cls === 'ok' || cls === 'accent' ? 'mastered' : cls === 'warn' ? 'fragile' : cls === 'bad' ? 'weak' : undefined;
                return <i key={pc.id} data-state={state} />;
              })}
            </div>
          )}
        </div>
        <span className="kb-num kb-caption">
          {isPast ? t.common.done : formatCountdown(course.exam.dateIso, new Date(), countdownLabels)}
        </span>
      </li>
    );
  };

  return (
    <section className="kb-stack">
      {titled && <h2 className="kb-heading">{t.hub.courses}</h2>}
      {active.length > 0 && <ul className="tiwi-course-list">{active.map((c) => row(c, false))}</ul>}
      {past.length > 0 && (
        <details className="tiwi-disclosure">
          <summary>{t.common.pastExams}</summary>
          <ul className="tiwi-course-list">{past.map((c) => row(c, true))}</ul>
        </details>
      )}
      {children}
      <div className="kb-row">
        <a href={engine.connected ? '#/setup/new' : '#/add-course'} className="kb-link">
          <Glyph name="plus" />
          <span>{t.hub.addCourse}</span>
        </a>
        {engine.connected && (
          <a href="#/add-course" className="kb-link">
            <Glyph name="notes" />
            <span>{t.hub.addByHand}</span>
          </a>
        )}
      </div>
    </section>
  );
}
