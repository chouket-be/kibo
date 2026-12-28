import { useEffect, useState } from 'react';
import { Calendar, ChevronRight, Home, Layers, Maximize2, Menu, Minimize2, ScrollText, Search, Upload } from 'lucide-react';
import { CommandPalette } from './components/CommandPalette';
import { FormulaDrawer } from './components/FormulaDrawer';
import { ReadingMenu } from './components/ReadingMenu';
import { Sidebar } from './components/Sidebar';
import { useCourseCatalog } from './store/courseStore';
import { useStudyStore } from './store/useStudyStore';
import { CourseId } from './types/course';
import { parseHash, Route, routeToHash } from './utils/router';
import { ChapterView } from './views/ChapterView';
import { CourseView } from './views/CourseView';
import { CourseFlashcardsView, CourseGlossaryView, GlobalReviewView } from './views/GlobalReviewView';
import { ErrorsView } from './views/ErrorsView';
import { HubView } from './views/HubView';
import { ImportView } from './views/ImportView';
import { MockExamView } from './views/MockExamView';
import { ScheduleView } from './views/ScheduleView';

export function App() {
  const { courses, allChapters, getCourse, getChapter } = useCourseCatalog();
  const { state, toggleFocusMode, getDueCardKeys } = useStudyStore();
  const validIds = new Set(courses.map((c) => c.id));
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash, validIds));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [formulaOpen, setFormulaOpen] = useState(false);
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
    if (route.name === 'hub') return <span className="current">Study Hub</span>;
    if (route.name === 'review') {
      return (
        <>
          <a href="#/">Hub</a>
          <ChevronRight size={13} />
          <span className="current">Daily review</span>
        </>
      );
    }
    if (route.name === 'errors') {
      return (
        <>
          <a href="#/">Hub</a>
          <ChevronRight size={13} />
          <span className="current">Error notebook</span>
        </>
      );
    }
    if (route.name === 'import') {
      return (
        <>
          <a href="#/">Hub</a>
          <ChevronRight size={13} />
          <span className="current">Import / AI prompts</span>
        </>
      );
    }
    if (route.name === 'schedule') {
      return (
        <>
          <a href="#/">Hub</a>
          <ChevronRight size={13} />
          <span className="current">Blocus schedule</span>
        </>
      );
    }
    if (!activeCourse) return null;
    if (route.name === 'course') {
      return (
        <>
          <a href="#/">Hub</a>
          <ChevronRight size={13} />
          <span className="current">{activeCourse.code}</span>
        </>
      );
    }
    if (route.name === 'course-exam' || route.name === 'course-flashcards' || route.name === 'course-glossary') {
      const label =
        route.name === 'course-exam' ? 'Mock exam' : route.name === 'course-flashcards' ? 'Flashcards' : 'Glossary';
      return (
        <>
          <a href="#/">Hub</a>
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
        <a href="#/">Hub</a>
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
                Chapter {route.chapterId} is queued for an upcoming build batch.
              </p>
              <a href={routeToHash({ name: 'course', courseId: course.id })} className="btn btn-secondary btn-sm">
                Return to {course.code} syllabus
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
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>
            <nav className="breadcrumb" aria-label="Breadcrumb">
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
                title="Formula sheet (F)"
                aria-label="Open formula sheet"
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
              title="Search (⌘K)"
              aria-label="Open search palette"
            >
              <Search size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${state.focusMode ? 'active' : ''}`}
              onClick={toggleFocusMode}
              data-role="focus" title={state.focusMode ? 'Exit focus mode' : 'Focus mode (hide sidebar)'}
              aria-label="Toggle focus mode"
            >
              {state.focusMode ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </div>
        </header>

        <main className="content-wrap">{renderMain()}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <FormulaDrawer open={formulaOpen} course={formulaCourse} onClose={() => setFormulaOpen(false)} />

      {/* Mobile bottom tab bar (visible <= 720px) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
        <a href="#/" className={`mbn-item ${route.name === 'hub' ? 'active' : ''}`}>
          <Home size={18} />
          <span>Hub</span>
        </a>
        <a href="#/schedule" className={`mbn-item ${route.name === 'schedule' ? 'active' : ''}`}>
          <Calendar size={18} />
          <span>Schedule</span>
        </a>
        <a href="#/review" className={`mbn-item ${route.name === 'review' ? 'active' : ''}`}>
          <span className="mbn-icon-wrap">
            <Layers size={18} />
            {dueTotal > 0 && <span className="mbn-badge">{dueTotal > 99 ? '99+' : dueTotal}</span>}
          </span>
          <span>Cards</span>
        </a>
        <a href="#/import" className={`mbn-item ${route.name === 'import' ? 'active' : ''}`}>
          <Upload size={18} />
          <span>Import</span>
        </a>
        <button type="button" className="mbn-item mbn-btn" onClick={() => setPaletteOpen(true)}>
          <Search size={18} />
          <span>Lookup</span>
        </button>
      </nav>
    </div>
  );
}
