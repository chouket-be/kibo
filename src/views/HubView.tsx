import { Glyph, PageHeader } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { EmptyHub } from './EmptyHub';
import { HubCourses } from './HubCourses';
import { SessionOverCard } from './SessionOverCard';
import { useCourseCatalog } from '../store/courseStore';
import { useActiveCourses } from '../store/useActiveCourses';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { isSessionOver, nextExam } from '../utils/examStatus';
import { routeToHash } from '../utils/router';
import { studyTarget } from '../utils/studyDay';
import {
  formatShortDate,
  getTodayDateStr,
  formatLongDate,
} from '../utils/scheduleEngine';

interface HubViewProps {
  onOpenSearch?: () => void;
  onOpenFormula?: () => void;
}

export function HubView({ onOpenSearch, onOpenFormula }: HubViewProps) {
  const { t } = useI18n();
  const { courses, allChapters, termConfig, getCourse, isCustom } = useCourseCatalog();
  const { active, chapters: activeChapters } = useActiveCourses();
  const { state, getDueCardKeys, getNewCardKeys } = useStudyStore();
  const dueCount = getDueCardKeys(activeChapters).length;
  const newCount = getNewCardKeys(activeChapters).length;
  const periodStart = termConfig.period.start;

  const studyPlan = usePlan();
  const plan = studyPlan.days;
  const now = new Date();
  const todayStr = getTodayDateStr(now);
  const clock = now.toTimeString().slice(0, 5);
  // Before the period, the first planned day stands for today.
  const todayPlan = plan.find((d) => d.date === todayStr) ?? plan[0];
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

  // A chapter of a past exam is only proposed when no other course is left.
  const resumable = active.length ? activeChapters : allChapters;
  const firstChapter = resumable[0];
  const validLastVisited =
    state.lastVisited &&
    resumable.some(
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

  const over = isSessionOver(courses, termConfig.period, now);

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
          {window.atelierInstaller
            ? <a className="kb-link" href="#/import">{t.hub.sampleImport}</a>
            : <a className="kb-link" href="#/setup">{t.setup.prepare}</a>}
        </div>
      )}

      {over ? (
        <SessionOverCard
          ahead={nextExam(courses, now)}
          resume={validLastVisited ? continueTarget : undefined}
        />
      ) : (
        <section className="kibo-home-primary" aria-label={t.hub.todayScheduleAria}>
          <div className="kb-stack" style={{ gap: 'var(--cq-space-2)' }}>
            {focusBlock ? (
              <>
                <div className="kb-caption">
                  <span className="kb-num">{focusBlock.start}–{focusBlock.end}</span>
                  {focusBlock.courseId ? ` · ${getCourse(focusBlock.courseId).code}` : ''}
                  {notStarted && todayPlan ? ` · ${formatLongDate(todayPlan.date, t.locale)}` : ''}
                </div>
                <h2 className="kibo-page-title">{focusBlock.title}</h2>
                {focusBlock.adaptiveReason && <p className="kibo-page-lead">{focusBlock.adaptiveReason}</p>}
              </>
            ) : (
              <>
                <div className="kb-caption">
                  {continueTarget.courseCode}
                  {todayPlan ? ` · ${formatShortDate(todayPlan.date, t.locale)}` : ''}
                </div>
                <h2 className="kibo-page-title">{continueTarget.label}</h2>
              </>
            )}
          </div>

          <div className="kb-row">
            {target && (
              <a href={target.href} className="kibo-btn kibo-btn-primary">
                {target.authored ? t.hub.openChapter : t.schedule.openCourseSyllabus}
              </a>
            )}
            {(!target || (validLastVisited && target.href !== continueTarget.href)) && firstChapter && (
              <a href={continueTarget.href} className={target ? 'kibo-btn' : 'kibo-btn kibo-btn-primary'}>
                {validLastVisited ? `${t.hub.continueStudying} : ${continueTarget.label}` : t.hub.openChapter}
              </a>
            )}
            <a href={scheduleHref} className="kibo-btn">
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
      )}

      {(dueCount > 0 || newCount > 0 || hasFormulaSheet) && (
        <div className="kibo-sync-strip">
          {(dueCount > 0 || newCount > 0) && (
            <a className="kb-link kb-row" href="#/review">
              <Glyph name="flashcards" />
              {dueCount > 0
                ? `${t.hub.reviewCards} · ${fmt(t.hub.dueCount, { n: dueCount })}`
                : fmt(newCount === 1 ? t.hub.newCardsOne : t.hub.newCards, { n: newCount })}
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

      <HubCourses />
    </>
  );
}
