import { useState } from 'react';
import { Glyph } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { useActiveCourses } from '../store/useActiveCourses';
import { useCourseCatalog } from '../store/courseStore';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { daysUntil } from '../utils/examTime';
import { Priority, PriorityReason, reviewPriority, reviewTarget } from '../utils/priority';
import { routeToHash } from '../utils/router';
import { isSelfStudy } from '../utils/selfStudy';

const SHOWN = 5;

/** The chapters to go back to, the most urgent first: five on Review, all of them in the readiness tab. */
export function ReviewFirst({ complete = false }: { complete?: boolean }) {
  const { t } = useI18n();
  const { active } = useActiveCourses();
  const { planTerm } = useCourseCatalog();
  const { state } = useStudyStore();
  const plan = usePlan();
  const [all, setAll] = useState(false);

  const byId = new Map(active.map((c) => [c.id, c]));
  const undated = new Set(active.filter((c) => Number.isNaN(daysUntil(c.exam.dateIso))).map((c) => c.id));
  const items = reviewPriority(plan, planTerm.chapterWeights, undated).filter((x) => byId.has(x.courseId));
  if (!items.length) return null;

  const why = (r: PriorityReason): string => {
    if (r.kind === 'unchecked') return t.review.unchecked;
    if (r.kind === 'level') return fmt(t.review.level, { n: r.n });
    return r.n === 1 ? t.review[`${r.kind}One`] : fmt(t.review[r.kind], { n: r.n });
  };
  const when = (days: number) => (days === 0 ? t.review.examToday : days === 1 ? t.review.examTomorrow : fmt(t.review.examIn, { n: days }));
  const href = (x: Priority) =>
    isSelfStudy(x.chapter)
      ? routeToHash({ name: 'course', courseId: x.courseId })
      : routeToHash({ name: 'chapter', courseId: x.courseId, chapterId: x.chapter.id, ...reviewTarget(x.chapter, state) });
  const shown = complete || all ? items.length : SHOWN;
  const rest = items.length - SHOWN;

  return (
    <>
      <section className="kb-stack kb-measure">
        <h2 className="kb-heading">{t.review.first}</h2>
        <ul className="kibo-course-list">
          {items.slice(0, shown).map((x) => {
            const course = byId.get(x.courseId)!;
            return (
              <li key={x.key} data-course={x.courseId}>
                <div className="kb-stack kb-tight">
                  <span className="kb-caption kb-row">
                    <span className="kibo-dot" style={{ background: course.colorVar }} />
                    <span style={{ flex: 1, minWidth: 0 }}>{course.code}{x.daysLeft !== undefined && ` · ${when(x.daysLeft)}`}</span>
                  </span>
                  <strong>{x.chapter.title}</strong>
                  <span className="kb-caption">{why(x.reason)}</span>
                </div>
                <a className="kibo-btn" href={href(x)}>
                  <Glyph name="revisit" />
                  <span>{t.review.again}</span>
                </a>
              </li>
            );
          })}
        </ul>
        {!complete && rest > 0 && (
          <div>
            <button type="button" className="kb-link kb-tap" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? t.review.less : rest === 1 ? t.review.moreOne : fmt(t.review.more, { n: rest })}
            </button>
          </div>
        )}
      </section>
      {!complete && <h2 className="kb-heading kb-measure">{t.nav.cardsTab}</h2>}
    </>
  );
}
