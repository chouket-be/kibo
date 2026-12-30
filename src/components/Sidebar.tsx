import { useRef, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { Glyph } from './Kibo';
import { KiboMark } from './KiboMark';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useActiveCourses } from '../store/useActiveCourses';
import { useStudyStore } from '../store/useStudyStore';
import { CourseId, CourseMeta } from '../types/course';
import { collectErrors } from '../views/ErrorsView';
import { Route, routeToHash } from '../utils/router';
import { getTodayDateStr } from '../utils/scheduleEngine';
import { daysBetween } from '../utils/mastery';

interface SidebarProps {
  route: Route;
  activeCourseId: CourseId | null;
  open: boolean;
  onCloseMobile: () => void;
  onOpenSearch: () => void;
}

export function Sidebar({ route, activeCourseId, open, onCloseMobile, onOpenSearch }: SidebarProps) {
  const { lang, setLang, t } = useI18n();
  const { courses, termConfig } = useCourseCatalog();
  const { active, past, chapters } = useActiveCourses();
  const {
    state,
    syncStatus,
    syncUser,
    syncNow,
    syncOff,
    cycleTheme,
    toggleReadingFont,
    getChapterStats,
    getDueCardKeys,
    exportProgressJSON,
    importProgressJSON,
    undoProgressImport,
  } = useStudyStore();
  const fileRef = useRef<HTMLInputElement>(null);

  const [pendingProgress, setPendingProgress] = useState<string | null>(null);

  const dueTotal = getDueCardKeys(chapters).length;
  const errors = collectErrors(state, Date.now(), undefined, chapters);
  const errorsCount = errors.questions.length + errors.exercises.length;
  const activeCourse = activeCourseId ? courses.find((c) => c.id === activeCourseId) : null;
  const todayStr = getTodayDateStr();
  const periodStart = termConfig.period.start;
  const periodEnd = termConfig.period.end;
  const blocusDayNum =
    todayStr >= periodStart && todayStr <= periodEnd
      ? daysBetween(periodStart, todayStr) + 1
      : null;

  const handleExport = () => {
    const blob = new Blob([exportProgressJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atelier-study-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      // Nothing to lose on a device that has no progress yet.
      if (state.updatedAt > 0) setPendingProgress(txt);
      else applyProgress(txt);
    });
    e.target.value = '';
  };

  const applyProgress = (txt: string) => {
    setPendingProgress(null);
    const res = importProgressJSON(txt);
    if (!res.ok) window.alert(res.error ?? t.sidebar.importError);
  };

  const themeLabel = t.themes[state.theme];

  const current = (active: boolean) => (active ? ('page' as const) : undefined);
  const syncText = syncStatus === 'synced' ? t.sidebar.synced : syncStatus === 'syncing' ? t.sidebar.syncing : t.sidebar.localOnly;

  const courseLink = (course: CourseMeta) => (
    <a
      key={course.id}
      href={routeToHash({ name: 'course', courseId: course.id })}
      data-course={course.id}
      className="kibo-nav-item"
      aria-current={current(activeCourseId === course.id && route.name === 'course')}
    >
      <span className="kibo-dot" style={{ background: course.colorVar }} />
      <span className="kb-nav-text">{course.shortTitle || course.code}</span>
    </a>
  );

  return (
    <>
      {open && <div className="kibo-nav-scrim" onClick={onCloseMobile} />}
      <aside className="kibo-sidebar" data-cq-theme="dark" aria-label={t.sidebar.primaryNav}>
        <a href="#/" className="kibo-brand" style={{ textDecoration: 'none' }} onClick={onCloseMobile}>
          <KiboMark height={26} label="" />
          <span className="kibo-wordmark">{termConfig.appName}</span>
          <img className="kibo-bookmark" src="./kibo/kibo-bookmark.svg" alt="" />
        </a>

        <nav className="kibo-nav" onClick={(e) => (e.target as HTMLElement).closest('a') && onCloseMobile()}>
          <a href="#/" className="kibo-nav-item" aria-current={current(route.name === 'hub')}>
            <Glyph name="home" />
            <span>{t.common.today}</span>
          </a>
          <a href="#/schedule" className="kibo-nav-item" aria-current={current(route.name === 'schedule')}>
            <Glyph name="planning" />
            <span>{t.common.schedule}</span>
            {blocusDayNum && (
              <span className="kibo-nav-note">{fmt(t.sidebar.dayOf, { day: blocusDayNum, total: daysBetween(periodStart, periodEnd) + 1 })}</span>
            )}
          </a>
          <a href="#/review" className="kibo-nav-item" aria-current={current(route.name === 'review')}>
            <Glyph name="review" />
            <span>{t.chapter.needsReview}</span>
            {dueTotal > 0 && <span className="kibo-nav-count">{dueTotal}</span>}
          </a>
          <a href="#/errors" className="kibo-nav-item" aria-current={current(route.name === 'errors')}>
            <Glyph name="revisit" />
            <span>{t.sidebar.errorNotebook}</span>
            {errorsCount > 0 && <span className="kibo-nav-count">{errorsCount}</span>}
          </a>
          <a href="#/import" className="kibo-nav-item" aria-current={current(route.name === 'import')}>
            <Glyph name="assistant" />
            <span>{t.sidebar.importAgents}</span>
          </a>

          <div className="kibo-nav-label">{t.sidebar.courses}</div>
          {active.map(courseLink)}
          {past.length > 0 && (
            <details className="kibo-nav-group">
              <summary className="kibo-nav-item">{t.common.pastExams}</summary>
              {past.map(courseLink)}
            </details>
          )}

          {activeCourse && !(route.name === 'chapter' && route.tab === 'study') && (
            <>
              <div className="kibo-nav-label">{fmt(t.sidebar.syllabus, { code: activeCourse.code })}</div>
              {activeCourse.plannedChapters.map((pc) => {
                const authored = activeCourse.chapters.find((ch) => ch.id === pc.id);
                if (!authored)
                  return (
                    <span key={pc.id} className="kibo-nav-item" aria-disabled="true" title={pc.selfStudy ? undefined : t.sidebar.queuedTooltip}>
                      <span className="kb-num">{pc.num}</span>
                      <span className="kb-nav-text">{pc.title}</span>
                      {!pc.selfStudy && <span className="kibo-nav-note">{t.common.queued}</span>}
                    </span>
                  );
                return (
                  <a
                    key={pc.id}
                    href={routeToHash({ name: 'chapter', courseId: activeCourse.id, chapterId: pc.id, tab: 'study' })}
                    className="kibo-nav-item"
                    aria-current={current(route.name === 'chapter' && route.chapterId === pc.id)}
                  >
                    <span className="kb-num">{pc.num}</span>
                    <span className="kb-nav-text">{pc.title}</span>
                    <span className="kibo-nav-note">{getChapterStats(authored).pct}%</span>
                  </a>
                );
              })}
              {activeCourse.chapters.length > 0 && (
                <a
                  href={routeToHash({ name: 'course-exam', courseId: activeCourse.id })}
                  className="kibo-nav-item"
                  aria-current={current(route.name === 'course-exam')}
                >
                  <Glyph name="mock-exam" />
                  <span>{t.sidebar.mockExam}</span>
                </a>
              )}
            </>
          )}
        </nav>

        <div className="kb-sidebar-foot">
          {undoProgressImport && (
            <div role="status" className="kb-row kb-caption">
              <span>{t.sidebar.progressReplaced}</span>
              <button type="button" className="kb-link" onClick={undoProgressImport}>
                {t.sidebar.undoProgress}
              </button>
            </div>
          )}
          <button type="button" className="kibo-nav-item" onClick={onOpenSearch}>
            <Glyph name="search" />
            <span>{t.common.search}</span>
            <kbd className="kibo-nav-note">⌘K</kbd>
          </button>
          {syncOff ? (
            <div className="kibo-nav-item">
              <Glyph name="refresh" />
              <span>{syncText}</span>
            </div>
          ) : (
            <button
              type="button"
              className="kibo-nav-item"
              onClick={() => void syncNow()}
              title={
                syncStatus === 'synced'
                  ? fmt(t.sidebar.syncedTitle, { user: syncUser ? ` (${syncUser})` : '' })
                  : syncStatus === 'syncing'
                    ? t.sidebar.syncingTitle
                    : t.sidebar.localOnlyTitle
              }
            >
              <Glyph name="refresh" />
              <span>{syncText}</span>
            </button>
          )}
          {/* Desktop app only: the main process takes this link (desktop/main.cjs). */}
          {window.atelierInstaller && (
            <a className="kibo-nav-item" href="kibo://reset">
              <Glyph name="refresh" />
              <span>{t.sidebar.restartSetup}</span>
            </a>
          )}
          <details className="kibo-nav-group">
            <summary className="kibo-nav-item">
              <Glyph name="settings" />
              <span>{t.sidebar.settings}</span>
            </summary>
            <button type="button" className="kibo-nav-item" onClick={cycleTheme} aria-label={fmt(t.sidebar.switchThemeAria, { theme: themeLabel })}>
              <Glyph name="theme" />
              <span>{t.sidebar.theme}</span>
              <span className="kibo-nav-note">{themeLabel}</span>
            </button>
            <button type="button" className="kibo-nav-item" onClick={() => setLang(lang === 'en' ? 'fr' : 'en')}>
              <span>{t.common.language}</span>
              <span className="kibo-nav-note">{lang.toUpperCase()}</span>
            </button>
            <button type="button" className="kibo-nav-item" onClick={toggleReadingFont} aria-label={t.sidebar.toggleFontAria}>
              <span>{t.readingMenu.font}</span>
              <span className="kibo-nav-note">{state.readingFont === 'serif' ? t.readingMenu.serif : t.readingMenu.sans}</span>
            </button>
            <button type="button" className="kibo-nav-item" onClick={handleExport}>
              <Glyph name="export" />
              <span>{t.sidebar.exportAria}</span>
            </button>
            <button type="button" className="kibo-nav-item" onClick={() => fileRef.current?.click()}>
              <Glyph name="import" />
              <span>{t.sidebar.importAria}</span>
            </button>
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={handleImport} />
          </details>
        </div>
      </aside>
      {pendingProgress !== null && (
        <ConfirmDialog
          title={t.sidebar.replaceProgressTitle}
          confirmLabel={t.sidebar.replaceProgress}
          onCancel={() => setPendingProgress(null)}
          onConfirm={() => applyProgress(pendingProgress)}
        >
          <p>{t.sidebar.replaceProgressBody}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
