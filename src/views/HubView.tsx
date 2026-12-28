import { BookOpen, Calendar, Layers, Search, ScrollText } from 'lucide-react';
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

  return (
    <div className="desk-hub">
      <header className="hub-header">
        <div className="hub-date-line">{todayFormatted}</div>
        <div className="desk-title-row">
          <h1 className="page-title">{termConfig.sessionTitle}</h1>
          {isCustom && <a className="desk-link" href="#/session">{t.hub.editSession}</a>}
        </div>
        {!isCustom && (
          <p className="page-lead">
            {t.hub.sampleNotice} <a href="#/import">{t.hub.sampleImport}</a>
          </p>
        )}
      </header>

      {/* Mobile Companion quick actions (visible <= 720px) */}
      <section className="mobile-companion" aria-label={t.hub.mobileDashboardAria}>
        <div className="mobile-quick-grid">
          <a href="#/review" className="mq-tile">
            <Layers size={18} />
            <span className="mq-title">{t.hub.reviewCards}</span>
            <span className="mq-sub mono">{dueKeys.length}</span>
          </a>
          <button type="button" className="mq-tile" onClick={onOpenSearch}>
            <Search size={18} />
            <span className="mq-title">{t.hub.fastLookup}</span>
          </button>
          {hasFormulaSheet && (
            <button type="button" className="mq-tile" onClick={onOpenFormula}>
              <ScrollText size={18} />
              <span className="mq-title">{t.hub.formulaSheet}</span>
            </button>
          )}
          <a href={todayPlan ? routeToHash({ name: 'schedule', date: todayPlan.date }) : '#/schedule'} className="mq-tile">
            <Calendar size={18} />
            <span className="mq-title">{t.hub.openSchedule}</span>
          </a>
        </div>
      </section>

      {/* Zone 1: Single calm Desk .visit block */}
      <section className="hub-today-visit" aria-label={t.hub.todayScheduleAria}>
        <div style={{ minWidth: 0 }}>
          {focusBlock ? (
            <>
              <div className="hub-visit-time">{focusBlock.start}</div>
              <div className="hub-visit-title">{focusBlock.title}</div>
              {focusBlock.adaptiveReason && <div className="hub-visit-sub">{focusBlock.adaptiveReason}</div>}
              <div className="hub-visit-sub">
                {focusBlock.courseId ? `${getCourse(focusBlock.courseId).code} · ` : ''}
                {focusBlock.start}–{focusBlock.end}
                {notStarted && todayPlan ? ` · ${formatLongDate(todayPlan.date, t.locale)}` : ''}
              </div>
            </>
          ) : (
            <>
              <div className="hub-visit-title">{continueTarget.label}</div>
              <div className="hub-visit-sub">
                {continueTarget.courseCode}
                {todayPlan ? ` · ${formatShortDate(todayPlan.date, t.locale)}` : ''}
              </div>
            </>
          )}
        </div>

        <div className="hub-visit-actions">
          {target && (
            <a href={target.href} className="btn">
              {target.authored ? t.hub.openChapter : t.schedule.openCourseSyllabus}
            </a>
          )}
          {(!target || (validLastVisited && target.href !== continueTarget.href)) && firstChapter && (
            <a href={continueTarget.href} className={target ? 'btn btn-plain' : 'btn'}>
              {validLastVisited ? `${t.hub.continueStudying} : ${continueTarget.label}` : t.hub.openChapter}
            </a>
          )}
          <a href={todayPlan ? routeToHash({ name: 'schedule', date: todayPlan.date }) : '#/schedule'} className="btn btn-plain">
            {t.hub.openSchedule}
          </a>
        </div>

        {transferBlockToday && (
          <div className="hub-visit-transfer">
            <span>{transferBlockToday.title}</span>
            <span className="mono">{transferBlockToday.start}–{transferBlockToday.end}</span>
          </div>
        )}

        {dueKeys.length > 0 && (
          <a href="#/review" className="hub-visit-due">
            <span>{fmt(t.hub.dueCount, { n: dueKeys.length })}</span>
            <span>{t.hub.reviewDueCards} →</span>
          </a>
        )}
      </section>

      {/* Zone 2: Clean Desk .ledger course list (icon + title + bar + countdown) */}
      <section>
        <h2 className="section-heading">{t.hub.courses}</h2>
        <div className="course-list">
          {courses.map((course) => {
            const outlook = studyPlan.courses.find((c) => c.courseId === course.id)!;
            const outside = !isTbaExamDate(course.exam.dateIso) && course.exam.dateIso.slice(0, 10) > periodEnd;
            const tintTone =
              outlook.projected >= 75 ? 'tone-ok' : outlook.projected < 50 ? 'tone-warn' : 'tone-sel';
            return (
              <a
                key={course.id}
                href={routeToHash({ name: 'course', courseId: course.id })}
                data-course={course.id}
                className="course-row"
              >
                <span className={`desk-tint ${tintTone}`} aria-hidden="true">
                  <BookOpen size={20} strokeWidth={1.75} />
                </span>
                <div className="course-row-main">
                  <h3 className="course-row-title">{course.shortTitle || course.title}</h3>
                  {outside ? <span className="course-row-out">{t.hub.outsidePeriod}</span> : <div className="segmented-bar" aria-hidden="true">
                    {course.plannedChapters.map((pc) => {
                      const m = studyPlan.chapters.find((x) => x.courseId === course.id && x.chapter.id === pc.id)?.mastery;
                      return (
                        <span
                          key={pc.id}
                          className={`seg lv-${m ? levelLabel(m, t.mastery).cls || 'none' : 'none'}`}
                        />
                      );
                    })}
                  </div>}
                </div>
                <div className="mono course-row-countdown">
                  {formatCountdown(course.exam.dateIso, now, countdownLabels)}
                </div>
              </a>
            );
          })}
        </div>
        <a href="#/add-course" className="desk-link">+ {t.hub.addCourse}</a>
      </section>
    </div>
  );
}
