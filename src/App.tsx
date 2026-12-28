import { useCallback, useEffect, useState } from 'react';
import { Calendar, ChevronRight, Home, Layers, Maximize2, Menu, Minimize2, ScrollText, Search, Upload } from 'lucide-react';
import { CopyErrorsButton } from './components/CopyErrorsButton';
import { CommandPalette } from './components/CommandPalette';
import { FormulaDrawer } from './components/FormulaDrawer';
import { ReadingMenu } from './components/ReadingMenu';
import { Sidebar } from './components/Sidebar';
import { UndoToast } from './components/UndoToast';
import { fmt, useI18n } from './i18n';
import { useCourseCatalog } from './store/courseStore';
import { useStudyStore } from './store/useStudyStore';
import { CourseId } from './types/course';
import { parseHash, Route, routeToHash } from './utils/router';
import { ChapterView } from './views/ChapterView';
import { CourseFormView } from './views/CourseFormView';
import { CourseView } from './views/CourseView';
import { CourseFlashcardsView, CourseGlossaryView, GlobalReviewView } from './views/GlobalReviewView';
import { ErrorsView } from './views/ErrorsView';
import { HubView } from './views/HubView';
import { ImportView } from './views/ImportView';
import { MockExamView } from './views/MockExamView';
import { ScheduleView } from './views/ScheduleView';
import { SessionFormView } from './views/SessionFormView';

export function App() {
  const { t } = useI18n();
  const { courses, allChapters, getCourse, getChapter, isLoaded, isCustom, undoImport, workspaceErrors, workspaceStatus, settleWorkspace } = useCourseCatalog();
  const { state, toggleFocusMode, getDueCardKeys } = useStudyStore();
  const validIds = new Set(courses.map((c) => c.id));
  const [requestedRoute, setRoute] = useState<Route>(() => parseHash(window.location.hash, validIds));
  // The catalog can change under an open course; its route is only parsed again after this render.
  const route: Route =
    'courseId' in requestedRoute && !validIds.has(requestedRoute.courseId) ? { name: 'hub' } : requestedRoute;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [removed, setRemoved] = useState<string | null>(null);
  const closeToast = useCallback(() => setRemoved(null), []);
  const dueTotal = getDueCardKeys(allChapters).length;

  useEffect(() => {
    const ids = new Set(courses.map((c) => c.id));
    setRoute(parseHash(window.location.hash, ids));
    const onHash = () => {
      setRoute(parseHash(window.location.hash, ids));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [courses]);

  const activeCourseId: CourseId | null =
    route.name === 'course' ||
    route.name === 'course-edit' ||
    route.name === 'course-exam' ||
    route.name === 'course-flashcards' ||
    route.name === 'course-glossary' ||
    route.name === 'chapter'
      ? route.courseId
      : null;

  const activeCourse = activeCourseId ? getCourse(activeCourseId) : null;
  const formulaCourse = activeCourse?.formulaSheetMarkdown ? activeCourse : courses.find((c) => c.formulaSheetMarkdown) ?? courses[0];

  // Global keyboard shortcuts: Cmd/Ctrl+K for search, F for formula drawer when available
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (!inInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f' && formulaCourse?.formulaSheetMarkdown) {
        e.preventDefault();
        setFormulaOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [formulaCourse]);

  // Close formula drawer if switching away from a course with a formula sheet
  useEffect(() => {
    if (!activeCourse?.formulaSheetMarkdown) setFormulaOpen(false);
  }, [activeCourse]);

  const renderBreadcrumb = () => {
    if (route.name === 'hub') return <span className="current">{t.app.studyHub}</span>;
    if (route.name === 'review') {
      return (
        <>
          <a href="#/">{t.common.hub}</a>
          <ChevronRight size={13} />
          <span className="current">{t.app.dailyReview}</span>
        </>
      );
    }
    if (route.name === 'errors') {
      return (
        <>
          <a href="#/">{t.common.hub}</a>
          <ChevronRight size={13} />
          <span className="current">{t.app.errorNotebook}</span>
        </>
      );
    }
    if (route.name === 'import') {
      return (
        <>
          <a href="#/">{t.common.hub}</a>
          <ChevronRight size={13} />
          <span className="current">{t.app.importPrompts}</span>
        </>
      );
    }
    if (route.name === 'schedule') {
      return (
        <>
          <a href="#/">{t.common.hub}</a>
          <ChevronRight size={13} />
          <span className="current">{t.app.blocusSchedule}</span>
        </>
      );
    }
    if (route.name === 'session' || route.name === 'course-new') {
      return (
        <>
          <a href="#/">{t.common.hub}</a>
          <ChevronRight size={13} />
          <span className="current">{route.name === 'session' ? t.sessionForm.title : t.courseForm.addTitle}</span>
        </>
      );
    }
    if (!activeCourse) return null;
    if (route.name === 'course') {
      return (
        <>
          <a href="#/">{t.common.hub}</a>
          <ChevronRight size={13} />
          <span className="current">{activeCourse.code}</span>
        </>
      );
    }
    if (route.name === 'course-edit' || route.name === 'course-exam' || route.name === 'course-flashcards' || route.name === 'course-glossary') {
      const label =
        route.name === 'course-edit' ? t.courseForm.edit : route.name === 'course-exam' ? t.app.mockExam : route.name === 'course-flashcards' ? t.app.flashcards : t.app.glossary;
      return (
        <>
          <a href="#/">{t.common.hub}</a>
          <ChevronRight size={13} />
          <a href={routeToHash({ name: 'course', courseId: activeCourse.id })}>{activeCourse.code}</a>
          <ChevronRight size={13} />
          <span className="current">{label}</span>
        </>
      );
    }
    const ch = getChapter(route.courseId, route.chapterId);
    return (
      <>
        <a href="#/">{t.common.hub}</a>
        <ChevronRight size={13} />
        <a href={routeToHash({ name: 'course', courseId: activeCourse.id })}>{activeCourse.code}</a>
        <ChevronRight size={13} />
        <span className="current">{ch ? `${String(ch.num).padStart(2, '0')}. ${ch.title}` : route.chapterId}</span>
      </>
    );
  };

  const renderMain = () => {
    switch (route.name) {
      case 'hub':
        return (
          <HubView
            onOpenSearch={() => setPaletteOpen(true)}
            onOpenFormula={() => setFormulaOpen(true)}
          />
        );
      case 'review':
        return <GlobalReviewView />;
      case 'errors':
        return <ErrorsView />;
      case 'import':
        return <ImportView />;
      case 'schedule':
        return <ScheduleView initialDate={route.date} />;
      case 'session':
        return <SessionFormView />;
      case 'course-new':
        return <CourseFormView key="new" onRemoved={setRemoved} />;
      case 'course-edit':
        // The sample is not the student's to edit.
        if (isCustom) return <CourseFormView key={route.courseId} course={getCourse(route.courseId)} onRemoved={setRemoved} />;
        return <CourseView key={route.courseId} course={getCourse(route.courseId)} onOpenFormula={() => setFormulaOpen(true)} />;
      case 'course':
        return <CourseView key={route.courseId} course={getCourse(route.courseId)} onOpenFormula={() => setFormulaOpen(true)} />;
      case 'course-exam':
        return <MockExamView key={route.courseId} course={getCourse(route.courseId)} />;
      case 'course-flashcards':
        return <CourseFlashcardsView key={route.courseId} course={getCourse(route.courseId)} />;
      case 'course-glossary':
        return <CourseGlossaryView key={route.courseId} course={getCourse(route.courseId)} />;
      case 'chapter': {
        const course = getCourse(route.courseId);
        const chapter = getChapter(route.courseId, route.chapterId);
        if (!chapter) {
          return (
            <div className="empty-state">
              <p style={{ color: 'var(--ink-primary)', fontWeight: 500, margin: '0 0 12px' }}>
                {fmt(t.app.chapterQueued, { id: route.chapterId })}
              </p>
              <a href={routeToHash({ name: 'course', courseId: course.id })} className="btn btn-secondary btn-sm">
                {fmt(t.app.returnToSyllabus, { code: course.code })}
              </a>
            </div>
          );
        }
        return (
          <ChapterView
            key={`${route.courseId}:${route.chapterId}`}
            course={course}
            chapter={chapter}
            tab={route.tab}
            section={route.section}
            onOpenFormula={() => setFormulaOpen(true)}
          />
        );
      }
    }
  };

  // Never flash the sample course before the student's own workspace is read.
  if (!isLoaded) return null;

  return (
    <div className="app-shell" data-focus={state.focusMode ? 'true' : 'false'} data-course={activeCourseId ?? undefined}>
      <Sidebar
        route={route}
        activeCourseId={activeCourseId}
        open={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onOpenSearch={() => setPaletteOpen(true)}
      />

      <div className="main-area">
        <header className="topbar-slim">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label={t.app.openNavMenu}
            >
              <Menu size={18} />
            </button>
            <nav className="breadcrumb" aria-label={t.app.breadcrumb}>
              {renderBreadcrumb()}
            </nav>
          </div>

          <div className="topbar-right">
            {route.name === 'chapter' && <ReadingMenu />}
            {activeCourse?.formulaSheetMarkdown && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setFormulaOpen(true)}
                title={t.app.formulaSheetTitle}
                aria-label={t.app.openFormulaSheet}
              >
                <ScrollText size={15} />
                <span className="mono" style={{ fontSize: '0.72rem' }}>
                  F
                </span>
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={() => setPaletteOpen(true)}
              title={t.app.searchTitle}
              aria-label={t.app.openSearchPalette}
            >
              <Search size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${state.focusMode ? 'active' : ''}`}
              onClick={toggleFocusMode}
              data-role="focus" title={state.focusMode ? t.app.exitFocusMode : t.app.enterFocusMode}
              aria-label={t.app.toggleFocusMode}
            >
              {state.focusMode ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </div>
        </header>

        <main className="content-wrap">
          {workspaceStatus !== 'ok' && (
            <div className="callout callout-warn" role="alert" style={{ marginBottom: 20 }}>
              <div className="callout-label">
                {workspaceStatus === 'conflict' ? t.app.workspaceConflict : t.app.workspaceUnwritten}
              </div>
              <div className="callout-body">
                <p>{workspaceStatus === 'conflict' ? t.app.workspaceConflictBody : t.app.workspaceUnwrittenBody}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {workspaceStatus === 'conflict' && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void settleWorkspace('file')}>
                      {t.app.workspaceUseFile}
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void settleWorkspace('mine')}>
                    {workspaceStatus === 'conflict' ? t.app.workspaceKeepMine : t.app.workspaceRetry}
                  </button>
                </div>
              </div>
            </div>
          )}
          {workspaceErrors.length > 0 && (
            <div className="callout callout-warn" role="alert" style={{ marginBottom: 20 }}>
              <div className="callout-label">{t.app.workspaceInvalid}</div>
              <div className="callout-body">
                <p>{t.app.workspaceInvalidBody}</p>
                <ul>
                  {workspaceErrors.slice(0, 5).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
                {workspaceErrors.length > 5 && <p>{fmt(t.app.workspaceMoreErrors, { n: workspaceErrors.length - 5 })}</p>}
                <CopyErrorsButton errors={workspaceErrors} />
              </div>
            </div>
          )}
          {!(workspaceErrors.length > 0 && !courses.length && route.name === 'hub') && renderMain()}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <FormulaDrawer open={formulaOpen} course={formulaCourse} onClose={() => setFormulaOpen(false)} />

      <div role="status">
        {removed !== null && (
          <UndoToast key={removed} text={fmt(t.courseForm.removed, { title: removed })} onUndo={undoImport} onClose={closeToast} />
        )}
      </div>

      {/* Mobile bottom tab bar (visible <= 720px) */}
      <nav className="mobile-bottom-nav" aria-label={t.app.mobileQuickNav}>
        <a href="#/" className={`mbn-item ${route.name === 'hub' ? 'active' : ''}`}>
          <Home size={18} />
          <span>{t.common.hub}</span>
        </a>
        <a href="#/schedule" className={`mbn-item ${route.name === 'schedule' ? 'active' : ''}`}>
          <Calendar size={18} />
          <span>{t.common.schedule}</span>
        </a>
        <a href="#/review" className={`mbn-item ${route.name === 'review' ? 'active' : ''}`}>
          <span className="mbn-icon-wrap">
            <Layers size={18} />
            {dueTotal > 0 && <span className="mbn-badge">{dueTotal > 99 ? '99+' : dueTotal}</span>}
          </span>
          <span>{t.common.cards}</span>
        </a>
        <a href="#/import" className={`mbn-item ${route.name === 'import' ? 'active' : ''}`}>
          <Upload size={18} />
          <span>{t.common.import}</span>
        </a>
        <button type="button" className="mbn-item mbn-btn" onClick={() => setPaletteOpen(true)}>
          <Search size={18} />
          <span>{t.common.lookup}</span>
        </button>
      </nav>
    </div>
  );
}
