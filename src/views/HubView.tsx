import { BookOpen, Calendar, Clock, Layers, Play, ScrollText, Search } from 'lucide-react';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { levelLabel } from '../utils/mastery';
import { formatCountdown } from '../utils/examTime';
import { routeToHash } from '../utils/router';
import {
  formatShortDate,
  getTodayDateStr,
  isBlockCurrentNow,
  formatLongDate,
} from '../utils/scheduleEngine';

interface HubViewProps {
  onOpenSearch?: () => void;
  onOpenFormula?: () => void;
}

export function HubView({ onOpenSearch, onOpenFormula }: HubViewProps) {
  const { t } = useI18n();
  const { courses, allChapters, termConfig, getCourse } = useCourseCatalog();
  const countdownLabels = {
    tba: t.common.tba,
    daysLeft: t.common.daysLeft,
    tomorrow: t.common.tomorrow,
    today: t.common.today,
    done: t.common.done,
  };
  const { state, getCourseStats, getDueCardKeys } = useStudyStore();
  const dueKeys = getDueCardKeys(allChapters);
  const periodStart = termConfig.period.start;
  const periodEnd = termConfig.period.end;

  const studyPlan = usePlan();
  const plan = studyPlan.days;
  const todayStr = getTodayDateStr();
  const todayPlan =
    plan.find((d) => d.date === todayStr) ??
    (todayStr < periodStart ? plan[0] : todayStr > periodEnd ? plan[plan.length - 1] : plan[0]);
  const currentBlock = todayPlan?.blocks.find((b) => isBlockCurrentNow(todayPlan.date, b.start, b.end));
  const studyBlocksToday = todayPlan ? todayPlan.blocks.filter((b) => b.kind === 'study') : [];
  const notStarted = todayStr < periodStart;
  // The session of now, or the next one to do
  const focusBlock = currentBlock ?? studyBlocksToday.find((b) => !b.done && !b.missed) ?? studyBlocksToday[0];
  const transferBlockToday = todayPlan?.blocks.find((b) => b.kind === 'commute' || b.title.toLowerCase().includes('transfer') || b.title.toLowerCase().includes('trajet'));
  const nextCourse =
    courses.find((c) => {
      if (!c.exam.dateIso || c.exam.dateIso === 'TBA') return false;
      const ms = new Date(c.exam.dateIso).getTime();
      return Number.isFinite(ms) && ms >= Date.now();
    }) ?? courses[0];
  const hasFormulaSheet = courses.some((c) => Boolean(c.formulaSheetMarkdown));

  const todayFormatted = new Intl.DateTimeFormat(t.locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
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
          label: `${String(firstChapter.num).padStart(2, '0')}. ${firstChapter.title}`,
          courseCode: courses.find((c) => c.id === firstChapter.courseId)?.code ?? '',
          href: routeToHash({ name: 'chapter', courseId: firstChapter.courseId, chapterId: firstChapter.id, tab: 'study' }),
        }
      : {
          label: t.hub.openSchedule,
          courseCode: termConfig.termBadge,
          href: '#/schedule',
        };

  const activeCourseCount = courses.filter((c) => c.chapters.length > 0).length;

  return (
    <div>
      <header className="hub-header">
        <div className="hub-date-line">{todayFormatted}</div>
        <h1 className="page-title">{termConfig.sessionTitle}</h1>
        <p className="page-lead">
          {termConfig.sessionSubtitle} {t.hub.pressPrefix}{' '}
          <kbd className="mono" style={{ fontSize: '0.82em', padding: '1px 5px', border: '1px solid var(--border-strong)', borderRadius: 3 }}>
            ⌘K
          </kbd>{' '}
          {t.hub.pressSuffix}
        </p>
      </header>

      {/* Mobile Companion Dashboard (visible <= 720px) */}
      <section className="mobile-companion" aria-label={t.hub.mobileDashboardAria}>
        {nextCourse && (
          <div className="mc-top">
            <div>
              <div className="mono muted" style={{ fontSize: '0.72rem' }}>
                {fmt(t.hub.nextExam, { code: nextCourse.code })}
              </div>
              <div className="serif" style={{ fontSize: '1.15rem', fontWeight: 600 }}>
                {nextCourse.shortTitle}
              </div>
            </div>
            <span className="status-tag accent">{formatCountdown(nextCourse.exam.dateIso, new Date(), countdownLabels)}</span>
          </div>
        )}

        {todayPlan && (
          <div className="mc-now">
            <div className="mono muted" style={{ fontSize: '0.7rem', marginBottom: 2 }}>
              {notStarted
                ? fmt(t.hub.startsOn, { date: formatShortDate(todayPlan.date, t.locale) })
                : fmt(t.hub.todayDayOf, { day: todayPlan.dayIndex + 1, total: todayPlan.totalDays })}
            </div>
            {focusBlock ? (
              <div style={{ fontSize: '0.88rem', fontWeight: 500 }}>
                <span className="mono muted" style={{ marginRight: 6 }}>
                  {focusBlock.start}–{focusBlock.end}
                </span>
                {focusBlock.title}
              </div>
            ) : (
              <div style={{ fontSize: '0.88rem', fontWeight: 500 }}>{t.hub.restDay}</div>
            )}
          </div>
        )}

        <div className="mobile-quick-grid">
          <a href="#/review" className="mq-tile">
            <Layers size={18} />
            <span className="mq-title">{t.hub.reviewCards}</span>
            <span className="mq-sub mono">{fmt(t.hub.dueCount, { n: dueKeys.length })}</span>
          </a>
          <button type="button" className="mq-tile" onClick={onOpenSearch}>
            <Search size={18} />
            <span className="mq-title">{t.hub.fastLookup}</span>
            <span className="mq-sub">{t.hub.searchNotesTerms}</span>
          </button>
          {hasFormulaSheet && (
            <button type="button" className="mq-tile" onClick={onOpenFormula}>
              <ScrollText size={18} />
              <span className="mq-title">{t.hub.formulaSheet}</span>
              <span className="mq-sub">{t.hub.officialSheet}</span>
            </button>
          )}
          <a href={todayPlan ? routeToHash({ name: 'schedule', date: todayPlan.date }) : '#/schedule'} className="mq-tile">
            <Calendar size={18} />
            <span className="mq-title">{t.hub.dayCheckin}</span>
            <span className="mq-sub">
              {todayPlan?.feedback ? fmt(t.hub.loggedPct, { pct: todayPlan.feedback.dayFeeling }) : t.hub.pendingCheckin}
            </span>
          </a>
        </div>
      </section>

      {/* Chronological Exam Timeline Strip */}
      <section aria-label={t.hub.examScheduleAria} className="timeline-strip">
        {courses.map((course) => (
          <a
            key={course.id}
            href={routeToHash({ name: 'course', courseId: course.id })}
            className="timeline-node"
            style={{ ['--node-color' as string]: course.colorVar }}
          >
            <div className="timeline-top">
              <span className="timeline-code">{course.code}</span>
              <span className="timeline-countdown">
                <Clock size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                {formatCountdown(course.exam.dateIso, new Date(), countdownLabels)}
              </span>
            </div>
            <div className="timeline-title">{course.shortTitle}</div>
            <div className="timeline-meta">
              {course.exam.dateLabel} · {course.exam.timeLabel}
            </div>
            <div className="timeline-meta">
              {course.exam.format} ({course.exam.durationLabel}) · {course.exam.room}
            </div>
          </a>
        ))}
      </section>

      {/* Continue + Daily Review Row */}
      <section className="hub-actions-row">
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
          <div>
            <div className="panel-label">{state.lastVisited ? t.hub.continueStudying : t.hub.startFirstExam}</div>
            <div className="serif" style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--ink-primary)' }}>
              {continueTarget.label}
            </div>
            <div className="muted mono" style={{ fontSize: '0.78rem', marginTop: 4 }}>
              {continueTarget.courseCode}
            </div>
          </div>
          <div className="continue-row">
            <a href={continueTarget.href} className="btn">
              <Play size={14} />
              {t.hub.openChapter}
            </a>
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              {t.hub.savedLocally}
            </span>
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="panel-label">{t.hub.queueTitle}</div>
            <div className="queue-stats">
              <span className="queue-num">{dueKeys.length}</span>
              <span className="muted" style={{ fontSize: '0.88rem' }}>
                {fmt(activeCourseCount === 1 ? t.hub.cardsDueOne : t.hub.cardsDueMany, { n: activeCourseCount })}
              </span>
            </div>
          </div>
          <div>
            <a href="#/review" className="btn btn-secondary">
              <Layers size={14} />
              {t.hub.reviewDueCards}
            </a>
          </div>
        </div>
      </section>

      {/* Today's Desk .visit Card */}
      {todayPlan && (
        <section className="hub-today-visit" aria-label={t.hub.todayScheduleAria}>
          <div style={{ minWidth: 0 }}>
            <div className="panel-label" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Calendar size={14} />
              <span>
                {notStarted
                  ? fmt(t.hub.planStartsOn, { date: formatLongDate(todayPlan.date, t.locale) })
                  : fmt(t.hub.scheduleDayOf, { day: todayPlan.dayIndex + 1, total: todayPlan.totalDays, date: formatShortDate(todayPlan.date, t.locale) })}
              </span>
              {todayPlan.feedback ? (
                <span className="status-tag ok">{fmt(t.hub.checkinLogged, { pct: todayPlan.feedback.dayFeeling })}</span>
              ) : (
                !notStarted && <span className="status-tag warn">{t.hub.checkinPending}</span>
              )}
            </div>
            {focusBlock ? (
              <>
                <div className="hub-visit-time">{focusBlock.start}</div>
                <div className="hub-visit-title">
                  {focusBlock.courseId && (
                    <span style={{ color: getCourse(focusBlock.courseId).colorVar, marginRight: 8 }}>
                      {getCourse(focusBlock.courseId).code}
                    </span>
                  )}
                  {focusBlock.title}
                </div>
                <div className="hub-visit-sub">
                  {focusBlock.start}–{focusBlock.end} · {focusBlock.adaptiveReason ?? fmt(t.hub.studyBlocksCount, { n: studyBlocksToday.length })}
                </div>
              </>
            ) : (
              <>
                <div className="hub-visit-title">{t.hub.restDay}</div>
                <div className="hub-visit-sub">{fmt(t.hub.studyBlocksCount, { n: studyBlocksToday.length })}</div>
              </>
            )}
          </div>
          <div className="hub-visit-actions">
            <a href={routeToHash({ name: 'schedule', date: todayPlan.date })} className="btn btn-plain">
              {t.hub.openSchedule}
            </a>
            {!notStarted && (
              <a href={routeToHash({ name: 'schedule', date: todayPlan.date })} className="btn">
                {todayPlan.feedback ? t.hub.updateCheckin : t.hub.logFeedback}
              </a>
            )}
          </div>
          {transferBlockToday && (
            <div className="hub-visit-transfer">
              <span>{transferBlockToday.title}</span>
              <span className="mono">{transferBlockToday.start}–{transferBlockToday.end}</span>
            </div>
          )}
        </section>
      )}

      {/* Courses Overview — Desk .ledger */}
      <section>
        <h2 className="section-heading">{t.hub.courses}</h2>
        <div className="course-list">
          {courses.map((course) => {
            const st = getCourseStats(course);
            const outlook = studyPlan.courses.find((c) => c.courseId === course.id)!;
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
                <div>
                  <div className="course-row-head">
                    <span className="course-code-pill">{course.code}</span>
                    <span className="muted" style={{ fontSize: '0.8rem' }}>
                      {course.professor}
                    </span>
                  </div>
                  <h3 className="course-row-title">{course.title}</h3>
                  <p className="course-row-sub">
                    {course.exam.conditions} · {course.exam.weightSummary}
                  </p>
                </div>

                <div className="course-metrics">
                  <div className="course-metric-line">
                    <span>
                      {fmt(t.hub.levelExpected, { level: outlook.level, projected: outlook.projected })}
                    </span>
                  </div>
                  <div className="segmented-bar" aria-hidden="true">
                    {course.plannedChapters.map((pc) => {
                      const m = studyPlan.chapters.find((x) => x.courseId === course.id && x.chapter.id === pc.id)?.mastery;
                      return (
                        <span
                          key={pc.id}
                          className={`seg lv-${m ? levelLabel(m, t.mastery).cls || 'none' : 'none'}`}
                        />
                      );
                    })}
                  </div>
                  <div className="course-metric-line">
                    <span>{fmt(t.hub.cardsDue, { n: st.cardsDue })}</span>
                    <span>
                      {fmt(t.hub.quizExStats, { qc: st.quizCorrect, qt: st.quizTotal, ed: st.exercisesDone, et: st.exercisesTotal })}
                    </span>
                  </div>
                </div>

                <div className="mono" style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                  {formatCountdown(course.exam.dateIso, new Date(), countdownLabels)}
                </div>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
