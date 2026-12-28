import { useCourseCatalog } from '../store/courseStore';
import { ChapterTab } from '../types/course';
import { levelLabel, TARGET } from '../utils/mastery';
import { ChapterOutlook, CourseOutlook, StudyPlan } from '../utils/planner';
import { routeToHash } from '../utils/router';
import { formatShortDate } from '../utils/scheduleEngine';

const STATUS: Record<CourseOutlook['status'], { label: string; cls: string }> = {
  done: { label: 'Exam done', cls: '' },
  'on-track': { label: 'On track', cls: 'ok' },
  tight: { label: 'Tight', cls: 'warn' },
  late: { label: 'Late', cls: 'bad' },
};
const hours = (min: number) => `${Math.round(min / 60)} h`;

function advice(c: CourseOutlook): string {
  if (c.status === 'done') return '';
  if (!c.atRisk.length) return 'With this plan, every chapter is ready for the exam.';
  const names = c.atRisk.slice(0, 3).map((x) => `${String(x.chapter.num).padStart(2, '0')}`).join(', ');
  return `${c.atRisk.length} chapter${c.atRisk.length > 1 ? 's' : ''} may stay under 60% (${names}${c.atRisk.length > 3 ? '…' : ''}). Change a rest or light day, or give up a session of another course.`;
}

function weakPoint(x: ChapterOutlook): string {
  const m = x.mastery;
  if (!m.started) return '';
  const out: string[] = [];
  if (m.quizAccuracy !== undefined) out.push(`quiz ${m.quizAccuracy}%`);
  if (m.openErrors) out.push(`${m.openErrors} to redo`);
  if (m.failedExercises) out.push(`${m.failedExercises} failed ex.`);
  if (m.rating !== undefined) out.push(`rated ${m.rating}%`);
  return out.join(' · ');
}

export function ReadinessPanel({ plan }: { plan: StudyPlan }) {
  const { getCourse } = useCourseCatalog();
  const link = (x: ChapterOutlook, tab: ChapterTab = 'study') =>
    routeToHash({ name: 'chapter', courseId: x.courseId, chapterId: x.chapter.id, tab });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="coverage-grid">
        {plan.courses.map((c) => {
          const course = getCourse(c.courseId);
          return (
            <section key={c.courseId} className="coverage-card" data-course={c.courseId}>
              <div className="rd-head">
                <span className="course-code-pill">{course.code}</span>
                <span className={`status-tag ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{course.shortTitle}</div>
              <div className="rd-bar" role="img" aria-label={`Level ${c.level}%, expected ${c.projected}% at the exam`}>
                <span className="rd-expected" style={{ width: `${c.projected}%` }} />
                <span className="rd-now" style={{ width: `${c.level}%` }} />
              </div>
              <div className="course-metric-line">
                <span>Now <strong className="mono">{c.level}%</strong></span>
                <span>Expected at the exam <strong className="mono">{c.projected}%</strong></span>
              </div>
              {c.status !== 'done' && (
                <p className="muted rd-text">
                  {c.daysLeft} days left · {hours(c.needMin)} of work to reach {TARGET}%, {hours(c.plannedMin)} planned. {advice(c)}
                </p>
              )}
            </section>
          );
        })}
      </div>

      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
        The level uses your quiz answers, flashcards, exercises, reading and check-ins. It goes down when you do not review a chapter.
      </p>

      {plan.courses.map((c) => {
        const course = getCourse(c.courseId);
        return (
          <section key={c.courseId} className="panel" data-course={c.courseId}>
            <h2 className="section-heading">{course.shortTitle}</h2>
            <div className="rd-list">
              {plan.chapters.filter((x) => x.courseId === c.courseId).map((x) => {
                const l = levelLabel(x.mastery);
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
                    <span className="mono muted rd-next">{x.nextDate ? formatShortDate(x.nextDate) : '—'}</span>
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
