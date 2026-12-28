import { useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Cloud,
  CloudOff,
  Download,
  Home,
  Layers,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  Sun,
  Type,
  Upload,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { KiboMark } from './KiboMark';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import { CourseId } from '../types/course';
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
    undoProgressImport,
  } = useStudyStore();
  const fileRef = useRef<HTMLInputElement>(null);

  const [pendingProgress, setPendingProgress] = useState<string | null>(null);

  const dueTotal = getDueCardKeys(allChapters).length;
  const errors = collectErrors(state, Date.now(), undefined, allChapters);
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

  const ThemeIcon = state.theme === 'dark' ? Moon : state.theme === 'light' ? Sun : Monitor;

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onCloseMobile} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} data-cq-theme="dark" aria-label={t.sidebar.primaryNav}>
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
          <span>{t.sidebar.searchEverything}</span>
          <kbd>⌘K</kbd>
        </button>

        <div className="sidebar-scroll">
          <div className="sidebar-section-label">{t.sidebar.workspace}</div>
          <a
            href="#/"
            className={`nav-item ${route.name === 'hub' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Home size={15} />
            <span>{t.common.today}</span>
          </a>
          <a
            href="#/review"
            className={`nav-item ${route.name === 'review' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Layers size={15} />
            <span>{t.chapter.needsReview}</span>
            {dueTotal > 0 && <span className="nav-pill">{dueTotal}</span>}
          </a>
          <a
            href="#/errors"
            className={`nav-item ${route.name === 'errors' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <RotateCcw size={15} />
            <span>{t.sidebar.errorNotebook}</span>
            {errorsCount > 0 && <span className="nav-pill">{errorsCount}</span>}
          </a>
          <a
            href="#/schedule"
            className={`nav-item ${route.name === 'schedule' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Calendar size={15} />
            <span>{t.common.schedule}</span>
            {blocusDayNum && (
              <span className="nav-meta">{fmt(t.sidebar.dayOf, { day: blocusDayNum, total: daysBetween(periodStart, periodEnd) + 1 })}</span>
            )}
          </a>
          <a
            href="#/import"
            className={`nav-item ${route.name === 'import' ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Upload size={15} />
            <span>{t.sidebar.importAgents}</span>
          </a>

          <div className="sidebar-section-label" style={{ marginTop: 10 }}>
            {t.sidebar.courses}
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
                <span>{course.shortTitle || course.code}</span>
              </a>
            );
          })}

          {activeCourse && !(route.name === 'chapter' && route.tab === 'study') && (
            <>
              <div className="sidebar-section-label" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between' }}>
                <span>{fmt(t.sidebar.syllabus, { code: activeCourse.code })}</span>
                {activeCourse.chapters.length > 0 && (
                  <span className="mono" style={{ fontWeight: 400 }}>
                    {activeCourse.chapters.length}/{activeCourse.plannedChapters.length}
                  </span>
                )}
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
                  <div key={pc.id} className="chapter-nav-item planned" title={pc.selfStudy ? undefined : t.sidebar.queuedTooltip}>
                    <span className="chapter-nav-num">{String(pc.num).padStart(2, '0')}</span>
                    <span className="chapter-nav-title">{pc.title}</span>
                    {!pc.selfStudy && <span className="chapter-nav-right">{t.common.queued}</span>}
                  </div>
                );
              })}

              {activeCourse.chapters.length > 0 && (
                <>
              <div className="sidebar-section-label" style={{ marginTop: 10 }}>
                {t.sidebar.courseTools}
              </div>
              <a
                href={routeToHash({ name: 'course-exam', courseId: activeCourse.id })}
                className={`nav-item ${route.name === 'course-exam' ? 'active' : ''}`}
                onClick={onCloseMobile}
              >
                <BookOpen size={14} />
                <span>{t.sidebar.mockExam}</span>
              </a>
                </>
              )}
            </>
          )}
        </div>

        <div className="sidebar-foot" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          {undoProgressImport && (
            <div role="status" style={{ fontSize: '0.82rem' }}>
              <div>{t.sidebar.progressReplaced}</div>
              <button type="button" className="icon-btn" onClick={undoProgressImport}>
                <RotateCcw size={15} />
                <span>{t.sidebar.undoProgress}</span>
              </button>
            </div>
          )}
          <button
            type="button"
            className={`sync-pill sync-${syncStatus}`}
            onClick={() => void syncNow()}
            title={
              syncStatus === 'synced'
                ? fmt(t.sidebar.syncedTitle, { user: syncUser ? ` (${syncUser})` : '' })
                : syncStatus === 'syncing'
                  ? t.sidebar.syncingTitle
                  : t.sidebar.localOnlyTitle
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
              {syncStatus === 'synced' ? t.sidebar.synced : syncStatus === 'syncing' ? t.sidebar.syncing : t.sidebar.localOnly}
            </span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={cycleTheme}
              title={fmt(t.sidebar.themeTitle, { theme: themeLabel })}
              aria-label={fmt(t.sidebar.switchThemeAria, { theme: themeLabel })}
            >
              <ThemeIcon size={15} />
              <span>{themeLabel}</span>
            </button>

            <div style={{ display: 'flex', gap: 2 }}>
              <button
                type="button"
                className="icon-btn mono"
                onClick={() => setLang(lang === 'en' ? 'fr' : 'en')}
                title={t.common.language}
                aria-label={`${t.common.language}: ${lang.toUpperCase()}`}
                style={{ fontSize: '0.72rem', fontWeight: 600 }}
              >
                {lang === 'en' ? 'EN' : 'FR'}
              </button>
              <button
                type="button"
                className={`icon-btn ${state.readingFont === 'serif' ? 'active' : ''}`}
                onClick={toggleReadingFont}
                title={fmt(t.sidebar.bodyFontTitle, { font: state.readingFont })}
                aria-label={t.sidebar.toggleFontAria}
              >
                <Type size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={handleExport}
                title={t.sidebar.exportTitle}
                aria-label={t.sidebar.exportAria}
              >
                <Download size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => fileRef.current?.click()}
                title={t.sidebar.importTitle}
                aria-label={t.sidebar.importAria}
              >
                <Upload size={15} />
              </button>
              <input ref={fileRef} type="file" accept="application/json" hidden onChange={handleImport} />
            </div>
          </div>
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
