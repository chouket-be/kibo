import { useCallback, useEffect, useState } from 'react';
import { CopyErrorsButton } from './components/CopyErrorsButton';
import { CommandPalette } from './components/CommandPalette';
import { Glyph, HeaderSlot } from './components/Kibo';
import { FormulaDrawer } from './components/FormulaDrawer';
import { ReadingMenu } from './components/ReadingMenu';
import { Sidebar } from './components/Sidebar';
import { UndoToast } from './components/UndoToast';
import { fmt, useI18n } from './i18n';
import { useCourseCatalog } from './store/courseStore';
import { useActiveCourses } from './store/useActiveCourses';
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
import { SetupView } from './views/setup/SetupView';
import { loadProfile } from './store/profile';
import { liveDraft, loadDraft, opensSetup } from './store/setup';

export function App() {
  const { t } = useI18n();
  const { courses, getCourse, getChapter, isLoaded, isCustom, termConfig, undoImport, workspaceErrors, workspaceStatus, settleWorkspace } = useCourseCatalog();
  const { state, toggleFocusMode, getDueCardKeys } = useStudyStore();
  const validIds = new Set(courses.map((c) => c.id));
  const [requestedRoute, setRoute] = useState<Route>(() => parseHash(window.location.hash, validIds));
  // The catalog can change under an open course; its route is only parsed again after this render.
  const route: Route =
    'courseId' in requestedRoute && !validIds.has(requestedRoute.courseId) ? { name: 'hub' } : requestedRoute;
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [removed, setRemoved] = useState<string | null>(null);
  const closeToast = useCallback(() => setRemoved(null), []);
  const dueTotal = getDueCardKeys(useActiveCourses().chapters).length;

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

  // Once left, the setup only opens again when asked, even in a browser that saves nothing.
  const [setupClosed, setSetupClosed] = useState(false);
  const closeSetup = useCallback(() => setSetupClosed(true), []);
  const startSetup =
    isLoaded && route.name === 'hub' && !setupClosed &&
    opensSetup({
      draft: liveDraft({ term: termConfig, courses, isCustom }, loadDraft(), loadProfile()),
      isCustom,
      hasErrors: workspaceErrors.length > 0,
      desktop: Boolean(window.atelierInstaller),
    });
  useEffect(() => {
    if (startSetup) window.location.replace('#/setup');
  }, [startSetup]);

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

  /** Path to this screen. The home needs none, and the last entry has no link. */
  const crumbs = (): { label: string; href?: string }[] => {
    const home = { label: t.common.hub, href: '#/' };
    switch (route.name) {
      case 'hub':
      case 'setup':
        return [];
      case 'review':
        return [home, { label: t.app.dailyReview }];
      case 'errors':
        return [home, { label: t.app.errorNotebook }];
      case 'import':
        return [home, { label: t.app.importPrompts }];
      case 'schedule':
        return [home, { label: t.app.blocusSchedule }];
      case 'session':
        return [home, { label: t.sessionForm.title }];
      case 'course-new':
        return [home, { label: t.courseForm.addTitle }];
    }
    if (!activeCourse) return [home];
    if (route.name === 'course') return [home, { label: activeCourse.code }];
    const course = { label: activeCourse.code, href: routeToHash({ name: 'course', courseId: activeCourse.id }) };
    if (route.name === 'chapter') {
      const ch = getChapter(route.courseId, route.chapterId);
      return [home, course, { label: ch ? `${ch.num}. ${ch.title}` : route.chapterId }];
    }
    const labels = {
      'course-edit': t.courseForm.edit,
      'course-exam': t.app.mockExam,
      'course-flashcards': t.app.flashcards,
      'course-glossary': t.app.glossary,
    };
    return [home, course, { label: labels[route.name] }];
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
        return <CourseFormView key="new" title={route.title} fromSetup={route.fromSetup} onRemoved={setRemoved} />;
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
            <div className="kibo-empty">
              <p>{fmt(t.app.chapterQueued, { id: route.chapterId })}</p>
              <a href={routeToHash({ name: 'course', courseId: course.id })} className="kb-link">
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
  if (!isLoaded || startSetup) return null;
  if (route.name === 'setup') return <SetupView step={route.step} onClose={closeSetup} />;

  return (
    <div className="kibo-shell" data-focus={state.focusMode ? 'true' : 'false'} data-nav={mobileOpen ? 'open' : undefined} data-course={activeCourseId ?? undefined}>
      <Sidebar
        route={route}
        activeCourseId={activeCourseId}
        open={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onOpenSearch={() => setPaletteOpen(true)}
      />

      <div className="kibo-workspace">
        <header className="kibo-header">
          <div className={`kibo-header-top ${route.name === 'hub' ? 'kb-phone-row' : ''}`}>
            <nav className="kibo-crumbs" aria-label={t.app.breadcrumb}>
              <ol>
                {crumbs().map((c, i) =>
                  c.href ? (
                    <li key={i}>
                      <a href={c.href}>{c.label}</a>
                    </li>
                  ) : (
                    <li key={i} aria-current="page">
                      {c.label}
                    </li>
                  )
                )}
              </ol>
            </nav>
            <div className="kibo-header-actions">
              <button type="button" className="kibo-btn kibo-btn-quiet kb-phone-only" onClick={() => setMobileOpen(true)} aria-label={t.app.openNavMenu}>
                <Glyph name="menu" />
                <span>{t.app.menu}</span>
              </button>
              {route.name === 'chapter' && <ReadingMenu />}
              {activeCourse?.formulaSheetMarkdown && (
                <button type="button" className="kibo-btn kibo-btn-quiet" onClick={() => setFormulaOpen(true)} title={t.app.formulaSheetTitle} aria-label={t.app.openFormulaSheet}>
                  <Glyph name="formulas" />
                </button>
              )}
              <button
                type="button"
                className="kibo-btn kibo-btn-quiet"
                onClick={toggleFocusMode}
                data-role="focus"
                aria-pressed={state.focusMode}
                title={state.focusMode ? t.app.exitFocusMode : t.app.enterFocusMode}
                aria-label={t.app.toggleFocusMode}
              >
                <Glyph name="focus" />
              </button>
            </div>
          </div>
          <div className="kb-header-body" ref={setHeaderSlot} />
        </header>

        <main className="kibo-page">
          <HeaderSlot.Provider value={headerSlot}>
          {workspaceStatus !== 'ok' && (
            <div className="kibo-error" role="alert">
              <strong>{workspaceStatus === 'conflict' ? t.app.workspaceConflict : t.app.workspaceUnwritten}</strong>
              <span>{workspaceStatus === 'conflict' ? t.app.workspaceConflictBody : t.app.workspaceUnwrittenBody}</span>
              <div className="kb-row">
                {workspaceStatus === 'conflict' && (
                  <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => void settleWorkspace('file')}>
                    {t.app.workspaceUseFile}
                  </button>
                )}
                <button type="button" className="kibo-btn" onClick={() => void settleWorkspace('mine')}>
                  {workspaceStatus === 'conflict' ? t.app.workspaceKeepMine : t.app.workspaceRetry}
                </button>
              </div>
            </div>
          )}
          {workspaceErrors.length > 0 && (
            <div className="kibo-error" role="alert">
              <strong>{t.app.workspaceInvalid}</strong>
              <span>{t.app.workspaceInvalidBody}</span>
              <ul>
                {workspaceErrors.slice(0, 5).map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
              {workspaceErrors.length > 5 && <span>{fmt(t.app.workspaceMoreErrors, { n: workspaceErrors.length - 5 })}</span>}
              <div>
                <CopyErrorsButton errors={workspaceErrors} />
              </div>
            </div>
          )}
          {!(workspaceErrors.length > 0 && !courses.length && route.name === 'hub') && renderMain()}
          </HeaderSlot.Provider>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <FormulaDrawer open={formulaOpen} course={formulaCourse} onClose={() => setFormulaOpen(false)} />

      <div role="status">
        {removed !== null && (
          <UndoToast key={removed} text={fmt(t.courseForm.removed, { title: removed })} onUndo={undoImport} onClose={closeToast} />
        )}
      </div>

      <nav className="kibo-tabbar" aria-label={t.app.mobileQuickNav}>
        <a href="#/" aria-current={route.name === 'hub' ? 'page' : undefined}>
          <Glyph name="home" />
          <span>{t.common.today}</span>
        </a>
        <a href="#/schedule" aria-current={route.name === 'schedule' ? 'page' : undefined}>
          <Glyph name="planning" />
          <span>{t.common.schedule}</span>
        </a>
        <a href="#/review" aria-current={route.name === 'review' ? 'page' : undefined}>
          <Glyph name="review" />
          <span>{dueTotal > 0 ? fmt(t.sidebar.dueCount, { n: dueTotal > 99 ? '99+' : dueTotal }) : t.common.cards}</span>
        </a>
        <a href="#/import" aria-current={route.name === 'import' ? 'page' : undefined}>
          <Glyph name="assistant" />
          <span>{t.common.import}</span>
        </a>
      </nav>
    </div>
  );
}
