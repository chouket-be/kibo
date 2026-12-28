import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { ChapterTab } from '../types/course';
import { levelLabel, TARGET } from '../utils/mastery';
import { ChapterOutlook, CourseOutlook, StudyPlan } from '../utils/planner';
import { routeToHash } from '../utils/router';
import { isSelfStudy } from '../utils/selfStudy';
import { formatShortDate } from '../utils/scheduleEngine';

const STATUS_CLS: Record<CourseOutlook['status'], string> = {
  done: '',
  'on-track': 'ok',
  tight: 'warn',
  late: 'bad',
};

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="coverage-grid">
        {plan.courses.map((c) => {
          const course = getCourse(c.courseId);
          return (
            <section key={c.courseId} className="coverage-card" data-course={c.courseId}>
              <div className="rd-head">
                <span className="course-code-pill">{course.code}</span>
                <span className={`status-tag ${STATUS_CLS[c.status]}`}>{statusLabel[c.status]}</span>
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{course.shortTitle || course.title}</div>
              <div className="rd-bar" role="img" aria-label={fmt(t.readiness.barAria, { level: c.level, projected: c.projected })}>
                <span className="rd-expected" style={{ width: `${c.projected}%` }} />
                <span className="rd-now" style={{ width: `${c.level}%` }} />
              </div>
              <div className="course-metric-line">
                <span>{t.readiness.now} <strong className="mono">{c.level}%</strong></span>
                <span>{t.readiness.expectedAtExam} <strong className="mono">{c.projected}%</strong></span>
              </div>
              {c.status !== 'done' && (
                <p className="muted rd-text">
                  {fmt(t.readiness.courseSummary, {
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

      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
        {t.readiness.explanation}
      </p>

      {plan.courses.map((c) => {
        const course = getCourse(c.courseId);
        return (
          <section key={c.courseId} className="panel" data-course={c.courseId}>
            <h2 className="section-heading">{course.shortTitle || course.title}</h2>
            <div className="rd-list">
              {plan.chapters.filter((x) => x.courseId === c.courseId).map((x) => {
                const l = levelLabel(x.mastery, t.mastery);
                return (
                  <a key={x.key} href={link(x)} className="rd-row">
                    <span className="mono muted">{String(x.chapter.num).padStart(2, '0')}</span>
                    <span className="rd-title">
                      {x.chapter.title}
                      {weakPoint(x) && <span className="muted rd-weak">{weakPoint(x)}</span>}
                    </span>
                    <span className="rd-bar" aria-hidden="true">
                      <span className="rd-expected" style={{ width: `${x.projected}%` }} />
                      <span className="rd-now" style={{ width: `${x.mastery.level}%` }} />
                    </span>
                    <span className="mono rd-num">{x.mastery.level}%</span>
                    <span className={`status-tag ${l.cls}`}>{l.label}</span>
                    <span className="mono muted rd-next">{x.nextDate ? formatShortDate(x.nextDate, t.locale) : '—'}</span>
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
