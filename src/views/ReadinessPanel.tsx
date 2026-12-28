import { Chip, type ChipTone, type StatusName } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { ChapterTab } from '../types/course';
import { levelLabel, TARGET } from '../utils/mastery';
import { ChapterOutlook, CourseOutlook, StudyPlan } from '../utils/planner';
import { routeToHash } from '../utils/router';
import { isSelfStudy } from '../utils/selfStudy';
import { formatShortDate } from '../utils/scheduleEngine';

const STATUS_CHIP: Record<CourseOutlook['status'], [ChipTone, StatusName]> = {
  done: ['muted', 'read'],
  'on-track': ['ok', 'mastered'],
  tight: ['warn', 'revisit'],
  late: ['err', 'error'],
};

/** Chip of a mastery level, by the class `levelLabel` gives it. */
const LEVEL_CHIP: Record<string, [ChipTone, StatusName]> = {
  '': ['muted', 'todo'],
  ok: ['ok', 'mastered'],
  accent: ['info', 'progress'],
  warn: ['warn', 'revisit'],
  bad: ['err', 'error'],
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
    <div className="kb-stack">
      <div className="kb-coverage">
        {plan.courses.map((c) => {
          const course = getCourse(c.courseId);
          const [tone, icon] = STATUS_CHIP[c.status];
          return (
            <section key={c.courseId} className="kb-card" data-course={c.courseId}>
              <div className="kb-row kb-split">
                <span className="kb-caption">{course.code}</span>
                <Chip tone={tone} icon={icon}>{statusLabel[c.status]}</Chip>
              </div>
              <strong>{course.shortTitle || course.title}</strong>
              <div className="kb-outlook" role="img" aria-label={fmt(t.readiness.barAria, { level: c.level, projected: c.projected })}>
                <i style={{ width: `${c.projected}%` }} />
                <i style={{ width: `${c.level}%` }} />
              </div>
              <div className="kb-row kb-split kb-caption">
                <span>{t.readiness.now} <strong className="kb-num">{c.level}%</strong></span>
                <span>{t.readiness.expectedAtExam} <strong className="kb-num">{c.projected}%</strong></span>
              </div>
              {c.status !== 'done' && (
                <p className="kb-lead kb-caption">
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

      <p className="kb-lead kb-caption">{t.readiness.explanation}</p>

      {plan.courses.map((c) => {
        const course = getCourse(c.courseId);
        return (
          <section key={c.courseId} className="kb-stack" data-course={c.courseId}>
            <h2 className="kb-heading">{course.shortTitle || course.title}</h2>
            <ul className="kibo-course-list">
              {plan.chapters.filter((x) => x.courseId === c.courseId).map((x) => {
                const l = levelLabel(x.mastery, t.mastery);
                const [tone, icon] = LEVEL_CHIP[l.cls];
                return (
                  <li key={x.key}>
                    <div className="kb-entry">
                      <span className="kb-num kb-caption">{String(x.chapter.num).padStart(2, '0')}</span>
                      <a className="kb-course-name" href={link(x)}>{x.chapter.title}</a>
                      {weakPoint(x) && <span className="kb-caption">{weakPoint(x)}</span>}
                      <span className="kb-outlook" aria-hidden="true">
                        <i style={{ width: `${x.projected}%` }} />
                        <i style={{ width: `${x.mastery.level}%` }} />
                      </span>
                      <span className="kb-num kb-caption">
                        {[`${x.mastery.level}%`, x.nextDate && formatShortDate(x.nextDate, t.locale)].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    <Chip tone={tone} icon={icon}>{l.label}</Chip>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
