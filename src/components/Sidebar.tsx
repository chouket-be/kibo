import { useRef } from 'react';
import {
  BookOpen,
  Calendar,
  Cloud,
  Coffee,
  CloudOff,
  Download,
  Home,
  Layers,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  Snowflake,
  Sun,
  Type,
  Upload,
} from 'lucide-react';
import { KiboMark } from './KiboMark';
import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import { CourseId } from '../types/course';
import { collectErrors } from '../views/ErrorsView';
import { formatCountdown } from '../utils/examTime';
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
  const { courses, allChapters, termConfig } = useCourseCatalog();
  const {
    state,
    syncStatus,
    syncUser,
    syncNow,
    cycleTheme,
    toggleReadingFont,
    getChapterStats,
    getDueCardKeys,
    exportProgressJSON,
    importProgressJSON,
  } = useStudyStore();
  const fileRef = useRef<HTMLInputElement>(null);

  const dueTotal = getDueCardKeys(allChapters).length;
  const errors = collectErrors(state, Date.now(), undefined, allChapters);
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
      const res = importProgressJSON(txt);
      if (!res.ok) window.alert(res.error ?? 'Could not import backup.');
    });
    e.target.value = '';
  };

  const ThemeIcon =
    state.theme === 'dark'
      ? Moon
      : state.theme === 'light'
        ? Sun
        : state.theme === 'sepia'
          ? Coffee
          : state.theme === 'nordic'
            ? Snowflake
            : Monitor;

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onCloseMobile} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-head">
          <a href="#/" className="brand" onClick={onCloseMobile}>
            <KiboMark height={22} label="" />
            <span>{termConfig.appName}</span>
          </a>
          <span className="mono muted" style={{ fontSize: '0.7rem' }}>
            {termConfig.termBadge}
          </span>
        </div>

        <button type="button" className="sidebar-search-btn" onClick={onOpenSearch}>
          <Search size={14} />
          <span>Search everything…</span>
          <kbd>⌘K</kbd>
        </button>

        <div className="sidebar-scroll">
          <div className="sidebar-section-label">Workspace</div>
          <a
            href="#/"
            className={`nav-item ${route.name === 'hub' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Home size={15} />
            <span>Study hub</span>
          </a>
          <a
            href="#/review"
            className={`nav-item ${route.name === 'review' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Layers size={15} />
            <span>Daily review</span>
            <span className="nav-meta">{dueTotal} due</span>
          </a>
          <a
            href="#/errors"
            className={`nav-item ${route.name === 'errors' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <RotateCcw size={15} />
            <span>Error notebook</span>
            <span className="nav-meta">{errors.questions.length + errors.exercises.length} to redo</span>
          </a>
          <a
            href="#/schedule"
            className={`nav-item ${route.name === 'schedule' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Calendar size={15} />
            <span>{termConfig.period.label}</span>
            <span className="nav-meta">{blocusDayNum ? `D${blocusDayNum}/${daysBetween(periodStart, periodEnd) + 1}` : 'Plan'}</span>
          </a>
          <a
            href="#/import"
            className={`nav-item ${route.name === 'import' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Upload size={15} />
            <span>Import / Agents</span>
          </a>

          <div className="sidebar-section-label" style={{ marginTop: 10 }}>
            Courses
          </div>
          {courses.map((course) => {
            const isActive = activeCourseId === course.id;
            return (
              <a
                key={course.id}
                href={routeToHash({ name: 'course', courseId: course.id })}
                data-course={course.id}
                className={`nav-item ${isActive && route.name === 'course' ? 'active' : ''}`}
                onClick={onCloseMobile}
              >
                <span className="course-dot" style={{ background: course.colorVar }} />
                <span>{course.code}</span>
                <span className="nav-meta">{formatCountdown(course.exam.dateIso)}</span>
              </a>
            );
          })}

          {activeCourse && (
            <>
              <div className="sidebar-section-label" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between' }}>
                <span>{activeCourse.code} syllabus</span>
                <span className="mono" style={{ fontWeight: 400 }}>
                  {activeCourse.chapters.length}/{activeCourse.plannedChapters.length}
                </span>
              </div>
              {activeCourse.plannedChapters.map((pc) => {
                const authored = activeCourse.chapters.find((ch) => ch.id === pc.id);
                const isCurrent = route.name === 'chapter' && route.courseId === activeCourse.id && route.chapterId === pc.id;
                if (authored) {
                  const st = getChapterStats(authored);
                  return (
                    <a
                      key={pc.id}
                      href={routeToHash({ name: 'chapter', courseId: activeCourse.id, chapterId: pc.id, tab: 'study' })}
                      className={`chapter-nav-item ${isCurrent ? 'active' : ''}`}
                      onClick={onCloseMobile}
                    >
                      <span className="chapter-nav-num">{String(pc.num).padStart(2, '0')}</span>
                      <span className="chapter-nav-title">{pc.title}</span>
                      <span className="chapter-nav-right">{st.pct}%</span>
                    </a>
                  );
                }
                return (
                  <div key={pc.id} className="chapter-nav-item planned" title="Queued for upcoming batch">
                    <span className="chapter-nav-num">{String(pc.num).padStart(2, '0')}</span>
                    <span className="chapter-nav-title">{pc.title}</span>
                    <span className="chapter-nav-right">queued</span>
                  </div>
                );
              })}

              <div className="sidebar-section-label" style={{ marginTop: 10 }}>
                Course tools
              </div>
              <a
                href={routeToHash({ name: 'course-exam', courseId: activeCourse.id })}
                className={`nav-item ${route.name === 'course-exam' ? 'active' : ''}`}
                onClick={onCloseMobile}
              >
                <BookOpen size={14} />
                <span>Mock exam</span>
              </a>
            </>
          )}
        </div>

        <div className="sidebar-foot" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <button
            type="button"
            className={`sync-pill sync-${syncStatus}`}
            onClick={() => void syncNow()}
            title={
              syncStatus === 'synced'
                ? `Synced with Cloudflare KV${syncUser ? ` (${syncUser})` : ''} — click to refresh`
                : syncStatus === 'syncing'
                  ? 'Syncing progress…'
                  : 'Local browser storage only — click to retry sync'
            }
          >
            {syncStatus === 'syncing' ? (
              <RefreshCw size={12} className="spin" />
            ) : syncStatus === 'synced' ? (
              <Cloud size={12} />
            ) : (
              <CloudOff size={12} />
            )}
            <span>
              {syncStatus === 'synced' ? 'Synced' : syncStatus === 'syncing' ? 'Syncing…' : 'Local only'}
            </span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={cycleTheme}
              title={`Theme: ${state.theme} (click to cycle)`}
              aria-label={`Switch theme (current: ${state.theme})`}
            >
              <ThemeIcon size={15} />
              <span style={{ textTransform: 'capitalize' }}>{state.theme}</span>
            </button>

            <div style={{ display: 'flex', gap: 2 }}>
              <button
                type="button"
                className={`icon-btn ${state.readingFont === 'serif' ? 'active' : ''}`}
                onClick={toggleReadingFont}
                title={`Body font: ${state.readingFont}`}
                aria-label="Toggle reading font"
              >
                <Type size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={handleExport}
                title="Export progress JSON"
                aria-label="Export progress"
              >
                <Download size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => fileRef.current?.click()}
                title="Import progress JSON"
                aria-label="Import progress"
              >
                <Upload size={15} />
              </button>
              <input ref={fileRef} type="file" accept="application/json" hidden onChange={handleImport} />
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
