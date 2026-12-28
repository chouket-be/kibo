import { Glyph, PageHeader } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { EmptyHub } from './EmptyHub';
import { useCourseCatalog } from '../store/courseStore';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { levelLabel } from '../utils/mastery';
import { formatCountdown } from '../utils/examTime';
import { routeToHash } from '../utils/router';
import { studyTarget } from '../utils/studyDay';
import {
  formatShortDate,
  getTodayDateStr,
  isTbaExamDate,
  formatLongDate,
} from '../utils/scheduleEngine';

interface HubViewProps {
  onOpenSearch?: () => void;
  onOpenFormula?: () => void;
}

export function HubView({ onOpenSearch, onOpenFormula }: HubViewProps) {
  const { t } = useI18n();
  const { courses, allChapters, termConfig, getCourse, isCustom } = useCourseCatalog();
  const countdownLabels = {
    tba: t.common.tba,
    daysLeft: t.common.daysLeft,
    tomorrow: t.common.tomorrow,
    today: t.common.today,
    done: t.common.done,
  };
  const { state, getDueCardKeys } = useStudyStore();
  const dueKeys = getDueCardKeys(allChapters);
  const periodStart = termConfig.period.start;
  const periodEnd = termConfig.period.end;

  const studyPlan = usePlan();
  const plan = studyPlan.days;
  const now = new Date();
  const todayStr = getTodayDateStr(now);
  const clock = now.toTimeString().slice(0, 5);
  const todayPlan =
    plan.find((d) => d.date === todayStr) ??
    (todayStr < periodStart ? plan[0] : todayStr > periodEnd ? plan[plan.length - 1] : plan[0]);
  const notStarted = todayStr < periodStart;
  const focusBlock = todayPlan?.blocks.find((b) =>
    b.kind === 'study' && b.courseId && !b.done && !b.missed &&
    (notStarted || (todayPlan.date === todayStr && b.end > clock))
  );
  const target = focusBlock?.courseId ? studyTarget(focusBlock, getCourse(focusBlock.courseId)) : null;
  const transferBlockToday = todayPlan?.blocks.find(
    (b) => b.kind === 'commute' || b.title.toLowerCase().includes('transfer') || b.title.toLowerCase().includes('trajet')
  );
  const hasFormulaSheet = courses.some((c) => Boolean(c.formulaSheetMarkdown));

  const todayFormatted = new Intl.DateTimeFormat(t.locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  const firstChapter = allChapters[0];
  const validLastVisited =
    state.lastVisited &&
    allChapters.some(
      (ch) => ch.courseId === state.lastVisited!.courseId && ch.id === state.lastVisited!.chapterId
    )
      ? state.lastVisited
      : null;
  const continueTarget = validLastVisited
    ? {
        label: validLastVisited.label,
        courseCode: courses.find((c) => c.id === validLastVisited.courseId)?.code ?? '',
        href: routeToHash({
          name: 'chapter',
          courseId: validLastVisited.courseId,
          chapterId: validLastVisited.chapterId,
          tab: (validLastVisited.tab as 'study') || 'study',
        }),
      }
    : firstChapter
      ? {
          label: firstChapter.title,
          courseCode: courses.find((c) => c.id === firstChapter.courseId)?.code ?? '',
          href: routeToHash({ name: 'chapter', courseId: firstChapter.courseId, chapterId: firstChapter.id, tab: 'study' }),
        }
      : {
          label: t.hub.noSession,
          courseCode: termConfig.termBadge,
          href: '#/schedule',
        };

  if (!courses.length) return <EmptyHub />;

  const scheduleHref = todayPlan ? routeToHash({ name: 'schedule', date: todayPlan.date }) : '#/schedule';

  return (
    <>
      <PageHeader
        title={termConfig.sessionTitle}
        lead={todayFormatted}
        actions={isCustom && <a className="kb-link" href="#/session">{t.hub.editSession}</a>}
      />

      {!isCustom && (
        <div className="kibo-sync-strip">
          <span>{t.hub.sampleNotice}</span>
          <a className="kb-link" href="#/import">{t.hub.sampleImport}</a>
        </div>
      )}

      <section className="kibo-home-primary" aria-label={t.hub.todayScheduleAria}>
        <div className="kb-stack" style={{ gap: 'var(--cq-space-2)' }}>
          {focusBlock ? (
            <>
              <div className="kb-caption">
                <span className="kb-num">{focusBlock.start}–{focusBlock.end}</span>
                {focusBlock.courseId ? ` · ${getCourse(focusBlock.courseId).code}` : ''}
                {notStarted && todayPlan ? ` · ${formatLongDate(todayPlan.date, t.locale)}` : ''}
              </div>
              <h2 className="kb-title">{focusBlock.title}</h2>
              {focusBlock.adaptiveReason && <p className="kb-lead">{focusBlock.adaptiveReason}</p>}
            </>
          ) : (
            <>
              <div className="kb-caption">
                {continueTarget.courseCode}
                {todayPlan ? ` · ${formatShortDate(todayPlan.date, t.locale)}` : ''}
              </div>
              <h2 className="kb-title">{continueTarget.label}</h2>
            </>
          )}
        </div>

        <div className="kb-row">
          {target && (
            <a href={target.href} className="kb-btn">
              {target.authored ? t.hub.openChapter : t.schedule.openCourseSyllabus}
            </a>
          )}
          {(!target || (validLastVisited && target.href !== continueTarget.href)) && firstChapter && (
            <a href={continueTarget.href} className={target ? 'kb-btn kb-btn-second' : 'kb-btn'}>
              {validLastVisited ? `${t.hub.continueStudying} : ${continueTarget.label}` : t.hub.openChapter}
            </a>
          )}
          <a href={scheduleHref} className="kb-btn kb-btn-second">
            {t.hub.openSchedule}
          </a>
        </div>

        {transferBlockToday && (
          <div className="kb-row kb-split kb-caption">
            <span>{transferBlockToday.title}</span>
            <span className="kb-num">{transferBlockToday.start}–{transferBlockToday.end}</span>
          </div>
        )}
      </section>

      {(dueKeys.length > 0 || hasFormulaSheet) && (
        <div className="kibo-sync-strip">
          {dueKeys.length > 0 && (
            <a className="kb-link kb-row" href="#/review">
              <Glyph name="flashcards" />
              {t.hub.reviewCards} · {fmt(t.hub.dueCount, { n: dueKeys.length })}
            </a>
          )}
          {hasFormulaSheet && (
            <button type="button" className="kb-link kb-row" onClick={onOpenFormula}>
              <Glyph name="formulas" />
              {t.hub.formulaSheet}
            </button>
          )}
          <button type="button" className="kb-link kb-phone-only" onClick={onOpenSearch}>
            {t.hub.fastLookup}
          </button>
        </div>
      )}

      <section className="kb-stack">
        <h2 className="kb-heading">{t.hub.courses}</h2>
        <ul className="kibo-course-list">
          {courses.map((course) => {
            const outside = !isTbaExamDate(course.exam.dateIso) && course.exam.dateIso.slice(0, 10) > periodEnd;
            return (
              <li key={course.id} data-course={course.id}>
                <div className="kb-stack" style={{ gap: 'var(--cq-space-2)' }}>
                  <a className="kb-course-name" href={routeToHash({ name: 'course', courseId: course.id })}>
                    {course.shortTitle || course.title}
                  </a>
                  {outside ? (
                    <span className="kb-caption">{t.hub.outsidePeriod}</span>
                  ) : (
                    <div className="kb-segments" aria-hidden="true">
                      {course.plannedChapters.map((pc) => {
                        const m = studyPlan.chapters.find((x) => x.courseId === course.id && x.chapter.id === pc.id)?.mastery;
                        return <i key={pc.id} data-level={m ? levelLabel(m, t.mastery).cls || undefined : undefined} />;
                      })}
                    </div>
                  )}
                </div>
                <span className="kb-num kb-caption">{formatCountdown(course.exam.dateIso, now, countdownLabels)}</span>
              </li>
            );
          })}
        </ul>
        <div>
          <a href="#/add-course" className="kb-link">+ {t.hub.addCourse}</a>
        </div>
      </section>
    </>
  );
}
