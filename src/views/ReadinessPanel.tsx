import { ReviewFirst } from './ReviewFirst';
import { Chip, ChipTone, StatusName } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { ChapterTab } from '../types/course';
import { levelLabel, TARGET } from '../utils/mastery';
import { ChapterOutlook, CourseOutlook, StudyPlan } from '../utils/planner';
import { routeToHash } from '../utils/router';
import { isSelfStudy } from '../utils/selfStudy';
import { formatShortDate } from '../utils/scheduleEngine';

type Tag = { tone: ChipTone; icon: StatusName };

const STATUS_TAGS: Record<CourseOutlook['status'], Tag> = {
  done: { tone: 'muted', icon: 'read' },
  'on-track': { tone: 'ok', icon: 'mastered' },
  tight: { tone: 'warn', icon: 'revisit' },
  late: { tone: 'err', icon: 'error' },
};

const LEVEL_TAGS: Record<string, Tag> = {
  ok: { tone: 'ok', icon: 'mastered' },
  accent: { tone: 'act', icon: 'progress' },
  warn: { tone: 'warn', icon: 'revisit' },
  bad: { tone: 'err', icon: 'error' },
  '': { tone: 'muted', icon: 'todo' },
};

const bar = (level: number, projected: number) => (
  <>
    <i className="tiwi-progress-projected" style={{ width: `${projected}%` }} />
    <i style={{ width: `${level}%` }} />
  </>
);

export function ReadinessPanel({ plan }: { plan: StudyPlan }) {
  const { t } = useI18n();
  const { getCourse } = useCourseCatalog();
  const statusLabel: Record<CourseOutlook['status'], string> = {
    done: t.readiness.statusDone,
    'on-track': t.readiness.statusOnTrack,
    tight: t.readiness.statusTight,
    late: t.readiness.statusLate,
  };
  const hours = (min: number) => fmt(t.readiness.hoursUnit, { n: Math.round(min / 60) });
  const advice = (c: CourseOutlook): string => {
    if (c.status === 'done') return '';
    const toCheck = plan.chapters.filter((x) => x.courseId === c.courseId && x.mastery.toCheck);
    const unchecked = toCheck.filter((x) => !isSelfStudy(x.chapter)).length;
    if (toCheck.length && !unchecked) return fmt(t.readiness.rateFirst, { n: toCheck.length });
    if (unchecked) return fmt(t.readiness.checkFirst, { n: unchecked });
    if (!c.atRisk.length) return t.readiness.allReady;
    const names = c.atRisk.slice(0, 3).map((x) => `${String(x.chapter.num).padStart(2, '0')}`).join(', ') + (c.atRisk.length > 3 ? '…' : '');
    return fmt(c.atRisk.length > 1 ? t.readiness.atRiskMany : t.readiness.atRiskOne, { n: c.atRisk.length, names });
  };
  const weakPoint = (x: ChapterOutlook): string => {
    const m = x.mastery;
    if (!m.started) return '';
    const out: string[] = [];
    if (m.quizAccuracy !== undefined) out.push(fmt(t.readiness.quizPct, { pct: m.quizAccuracy }));
    if (m.openErrors) out.push(fmt(t.readiness.toRedo, { n: m.openErrors }));
    if (m.failedExercises) out.push(fmt(t.readiness.failedEx, { n: m.failedExercises }));
    if (m.recurring) out.push(fmt(t.readiness.recurring, { n: m.recurring }));
    if (m.rating !== undefined) out.push(fmt(t.readiness.ratedPct, { pct: m.rating }));
    return out.join(' · ');
  };
  const link = (x: ChapterOutlook, tab: ChapterTab = 'study') =>
    isSelfStudy(x.chapter)
      ? routeToHash({ name: 'course', courseId: x.courseId })
      : routeToHash({ name: 'chapter', courseId: x.courseId, chapterId: x.chapter.id, tab });
  return (
    <>
      <div className="kb-cards">
        {plan.courses.map((c) => {
          const course = getCourse(c.courseId);
          return (
            <section key={c.courseId} className="tiwi-card" data-course={c.courseId}>
              <div className="kb-row kb-split">
                <strong className="kb-row">
                  <span className="tiwi-dot" style={{ background: course.colorVar }} />
                  {course.code}
                </strong>
                <Chip {...STATUS_TAGS[c.status]}>{statusLabel[c.status]}</Chip>
              </div>
              <div>{course.shortTitle || course.title}</div>
              <div className="tiwi-course-progress" role="img" aria-label={fmt(t.readiness.barAria, { level: c.level, projected: c.projected })}>
                {bar(c.level, c.projected)}
              </div>
              <div className="kb-row kb-split kb-caption">
                <span>{t.readiness.now} <strong className="kb-num">{c.level}%</strong></span>
                <span>{t.readiness.expectedAtExam} <strong className="kb-num">{c.projected}%</strong></span>
              </div>
              {c.status !== 'done' && (
                <p className="kb-caption kb-flat">
                  {fmt(c.dated ? t.readiness.courseSummary : t.readiness.courseSummaryUndated, {
                    days: c.daysLeft,
                    need: hours(c.needMin),
                    target: TARGET,
                    planned: hours(c.plannedMin),
                    advice: advice(c),
                  })}
                </p>
              )}
            </section>
          );
        })}
      </div>

      <ReviewFirst complete />

      <p className="tiwi-page-lead">{t.readiness.explanation}</p>

      {plan.courses.map((c) => {
        const course = getCourse(c.courseId);
        return (
          <section key={c.courseId} className="kb-stack" data-course={c.courseId}>
            <h2 className="kb-heading">{course.shortTitle || course.title}</h2>
            <ul className="tiwi-course-list">
              {plan.chapters.filter((x) => x.courseId === c.courseId).map((x) => {
                const l = levelLabel(x.mastery, t.mastery);
                return (
                  <li key={x.key}>
                    <div className="kb-stack kb-tight">
                      <a href={link(x)} className="kb-course-name">
                        <span className="kb-num">{String(x.chapter.num).padStart(2, '0')}</span> {x.chapter.title}
                      </a>
                      {weakPoint(x) && <span className="kb-caption">{weakPoint(x)}</span>}
                      <div className="tiwi-course-progress" aria-hidden="true">{bar(x.mastery.level, x.projected)}</div>
                    </div>
                    <div className="kb-stack kb-tight kb-end">
                      <Chip {...LEVEL_TAGS[l.cls]}>{l.label}</Chip>
                      <span className="kb-caption kb-num">
                        {x.mastery.level}%{x.nextDate ? ` · ${formatShortDate(x.nextDate, t.locale)}` : ''}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
