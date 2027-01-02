import { useCallback, useEffect, useRef, useState } from 'react';
import { CopyErrorsButton } from './components/CopyErrorsButton';
import { TransferBanner } from './web/Transfer';
import { downloadBackup, KIBO } from './store/webTransfer';
import { settleCopyOffer, useWindowCopy } from './engine/windowCopy';
import { CommandPalette } from './components/CommandPalette';
import { Glyph, HeaderSlot, StatusIcon } from './components/Tiwi';
import { TiwiMark } from './components/TiwiMark';
import { FormulaDrawer } from './components/FormulaDrawer';
import { ReadingMenu } from './components/ReadingMenu';
import { Sidebar, useEntries } from './components/Sidebar';
import { StartView } from './views/StartView';
import { Assistant } from './assistant/Assistant';
import { assistantFor } from './assistant/context';
import { setOnScreen, useOnScreen } from './assistant/screen';
import { CourseExam } from './exercises/CourseExam';
import { CourseSetupView } from './views/CourseSetupView';
import { CoursesView } from './views/CoursesView';
import { ProfileView } from './views/ProfileView';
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
import { FeedbackView } from './views/FeedbackView';
import { HubView } from './views/HubView';
import { ImportView, withoutAssistant } from './views/ImportView';
import { MockExamView } from './views/MockExamView';
import { ScheduleView } from './views/ScheduleView';
import { WorkSessionView } from './views/WorkSessionView';
import { SessionFormView } from './views/SessionFormView';
import { WebStart, WELCOMED } from './web/WebStart';
import { WriteChapter } from './web/WriteChapter';

export function App() {
  const { lang, t } = useI18n();
  const { courses, getCourse, getChapter, isLoaded, isCustom, isEngineCourse, isSample, engine, undoImport, workspaceErrors, workspaceStatus, settleWorkspace } = useCourseCatalog();
  const { state, progressKey, toggleFocusMode, saveIsNewer, syncIsNewer, saveBlocked, unsavedProgress, retrySave, justHidden, showItems, clearJustHidden } = useStudyStore();
  const copyOffered = useWindowCopy();
  const validIds = new Set(courses.map((c) => c.id));
  const [requestedRoute, setRoute] = useState<Route>(() => parseHash(window.location.hash, validIds));
  // The catalog can change under an open course; its route is only parsed again after this render.
  const route: Route =
    'courseId' in requestedRoute && !validIds.has(requestedRoute.courseId) ? { name: 'hub' } : requestedRoute;
  // A feedback opened from the profile is about what the student was doing before
  const lastScreen = useRef<Route['name']>('hub');
  if (route.name !== 'profile' && route.name !== 'feedback') lastScreen.current = route.name;
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [removed, setRemoved] = useState<string | null>(null);
  const closeToast = useCallback(() => setRemoved(null), []);
  const entries = useEntries(route);
  const onScreen = useOnScreen();
  // Asked to explain: the assistant listens until the student moves on
  useEffect(() => setOnScreen({ talk: undefined }), [requestedRoute]);
  useEffect(() => {
    if (onScreen.talk) setAssistantOpen(true);
  }, [onScreen.talk]);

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
    route.name === 'chapter' ||
    route.name === 'work'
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

  /** The engine holds no text of a chapter the student typed. */
  const typedHere = (route.name === 'chapter' || route.name === 'work') && !!getChapter(route.courseId, route.chapterId)?.handWritten;
  const assistant = engine.connected
    ? assistantFor(route, {
        engine: 'courseId' in route && isEngineCourse(route.courseId) && !typedHere,
        desktop: engine.present,
        title: route.name === 'chapter' || route.name === 'work' ? getChapter(route.courseId, route.chapterId)?.title : undefined,
        step: onScreen.talk,
        exercise: onScreen.exercise,
      })
    : null;

  /** Path to this screen. The main entries need none, and the last one has no link. */
  const crumbs = (): { label: string; href?: string }[] => {
    const courses = { label: t.nav.courses, href: '#/courses' };
    switch (route.name) {
      case 'import':
        return [courses, { label: withoutAssistant(engine) ? t.importView.plainTitle : t.app.importPrompts }];
      case 'session':
        return [{ label: t.nav.profile, href: '#/profile' }, { label: t.sessionForm.title }];
      case 'feedback':
        return [{ label: t.nav.profile, href: '#/profile' }, { label: t.feedback.title }];
      case 'course-new':
        return [courses, { label: t.courseForm.addTitle }];
      case 'course-setup':
        return [courses, { label: t.setup.manage }];
      case 'hub':
      case 'schedule':
      case 'courses':
      case 'work':
      case 'review':
      case 'errors':
      case 'start':
      case 'profile':
        return [];
    }
    if (!activeCourse) return [courses];
    if (route.name === 'course') return [courses, { label: activeCourse.code }];
    const course = { label: activeCourse.code, href: routeToHash({ name: 'course', courseId: activeCourse.id }) };
    if (route.name === 'chapter') {
      const ch = getChapter(route.courseId, route.chapterId);
      const planned = activeCourse.plannedChapters.find((p) => p.id === route.chapterId);
      return [courses, course, { label: ch ? `${ch.num}. ${ch.title}` : planned ? `${planned.num}. ${planned.title}` : route.chapterId }];
    }
    const labels = {
      'course-edit': t.courseForm.edit,
      'course-exam': t.app.mockExam,
      'course-flashcards': t.app.flashcards,
      'course-glossary': t.app.glossary,
    };
    return [courses, course, { label: labels[route.name] }];
  };

  const renderMain = () => {
    switch (route.name) {
      case 'hub':
        return (
          <HubView />
        );
      case 'courses':
        return <CoursesView />;
      case 'course-setup':
        // Only where the engine runs
        return engine.present ? <CourseSetupView key={route.setupId} setupId={route.setupId} /> : <CoursesView />;
      case 'start':
      case 'profile':
        return <ProfileView />;
      case 'feedback':
        return <FeedbackView from={route.from && route.from !== 'profile' ? route.from : lastScreen.current} />;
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
        if (isCustom && !isEngineCourse(route.courseId)) return <CourseFormView key={route.courseId} course={getCourse(route.courseId)} onRemoved={setRemoved} />;
        return <CourseView key={route.courseId} course={getCourse(route.courseId)} onOpenFormula={() => setFormulaOpen(true)} />;
      case 'course':
        return <CourseView key={route.courseId} course={getCourse(route.courseId)} onOpenFormula={() => setFormulaOpen(true)} />;
      case 'work': {
        const course = getCourse(route.courseId);
        const chapter = getChapter(route.courseId, route.chapterId);
        // Queued chapter: nothing to work on yet
        if (!chapter) return <CourseView key={route.courseId} course={course} onOpenFormula={() => setFormulaOpen(true)} />;
        return <WorkSessionView key={`${route.courseId}:${route.chapterId}:${route.purpose}`} course={course} chapter={chapter} route={route} />;
      }
      case 'course-exam':
        return engine.connected && isEngineCourse(route.courseId) && getCourse(route.courseId).chapters.some((ch) => !ch.handWritten) ? (
          <CourseExam key={route.courseId} course={getCourse(route.courseId)} />
        ) : (
          <MockExamView key={route.courseId} course={getCourse(route.courseId)} />
        );
      case 'course-flashcards':
        return <CourseFlashcardsView key={route.courseId} course={getCourse(route.courseId)} />;
      case 'course-glossary':
        return <CourseGlossaryView key={route.courseId} course={getCourse(route.courseId)} />;
      case 'chapter': {
        const course = getCourse(route.courseId);
        const chapter = getChapter(route.courseId, route.chapterId);
        if (!chapter) {
          const planned = course.plannedChapters.find((p) => p.id === route.chapterId);
          if (planned && (isCustom || isEngineCourse(course.id))) return <WriteChapter key={planned.id} course={course} chapter={planned} />;
          return (
            <div className="tiwi-empty">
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

  // A new student in the browser starts with the setup; anyone with work or a link stays where they are.
  const welcomed = () => {
    try { return Boolean(localStorage.getItem(WELCOMED)); } catch { return true; }
  };
  const newcomer = isLoaded && engine.known && !engine.present && isSample && !state.updatedAt && !saveIsNewer && !welcomed();
  useEffect(() => {
    if (newcomer && ['', '#', '#/'].includes(window.location.hash)) window.location.hash = '#/start';
  }, [newcomer]);

  // Never flash the sample course before the student's own workspace is read.
  if (!isLoaded) return null;
  if ((isSample || route.name === 'start') && !engine.known) {
    return (
      <div className="tiwi-empty tiwi-opening" role="status">
        <TiwiMark height={28} label="" />
        <p>{t.app.opening}</p>
      </div>
    );
  }
  const conflict = unsavedProgress.find(backup => backup.key === progressKey)?.conflict;
  const recovery = unsavedProgress.length > 0 && (
    <div className="tiwi-error" role="alert">
      <strong>{lang === 'fr' ? 'Progression non enregistrée sur cet appareil' : 'Progress not saved on this device'}</strong>
      {conflict ? (
        <span>{lang === 'fr'
          ? `Deux onglets ont modifié les mêmes éléments (${conflict.count}). Télécharge les deux copies pour les comparer. Choisis laquelle garder pour les différences ; les autres modifications seront conservées.`
          : `Both tabs changed the same items (${conflict.count}). Download both copies to compare. Choose which version to keep for conflicts; other changes will be preserved.`}</span>
      ) : (
        <span>{lang === 'fr'
          ? 'Télécharge tes réponses depuis cet onglet avant de le fermer. Le stockage est indisponible ou une autre page a changé la copie enregistrée.'
          : 'Download your answers from this tab before closing it. Storage is unavailable or another page changed the saved copy.'}</span>
      )}
      <div className="kb-row">
        {unsavedProgress.map(backup => (
          <button key={backup.key} type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => downloadBackup(backup.exportJSON())}>
            {lang === 'fr' ? 'Télécharger le secours JSON' : 'Download recovery JSON'}{unsavedProgress.length > 1 ? ` · ${backup.label}` : ''}
          </button>
        ))}
        {conflict ? (
          <>
            <button type="button" className="tiwi-btn" onClick={() => downloadBackup(conflict.exportSaved())}>
              {lang === 'fr' ? 'Télécharger la copie enregistrée' : 'Download saved copy'}
            </button>
            <button type="button" className="tiwi-btn" onClick={() => conflict.resolve(true)}>
              {lang === 'fr' ? 'Garder ma version' : 'Keep my version'}
            </button>
            <button type="button" className="tiwi-btn" onClick={() => conflict.resolve(false)}>
              {lang === 'fr' ? 'Garder la version enregistrée' : 'Keep saved version'}
            </button>
          </>
        ) : unsavedProgress.some(backup => backup.key === progressKey) && (
          <button type="button" className="tiwi-btn" onClick={retrySave}>
            {lang === 'fr' ? 'Réessayer l’enregistrement' : 'Retry saving'}
          </button>
        )}
      </div>
    </div>
  );

  const copyOffer = copyOffered && (
    <div className="tiwi-sync-strip" role="status">
      <span>{t.app.copyFound}</span>
      <a className="tiwi-btn tiwi-btn-primary" href="#/profile?copy">{t.app.copyRestore}</a>
      <button type="button" className="kb-link kb-tap" onClick={() => { if (window.confirm(t.app.copyRefuseConfirm)) settleCopyOffer(); }}>
        {t.app.copyRefuse}
      </button>
    </div>
  );

  // The first setup takes the whole window: the rest of Tiwi has nothing to show yet.
  if (route.name === 'start') return (
    <main className="tiwi-page tiwi-start">{recovery}{copyOffer}{engine.present ? <StartView /> : <WebStart />}</main>
  );

  const warnings = (
    <>
      {recovery}
      {copyOffer}
      {location.origin === KIBO && !saveIsNewer && <TransferBanner />}
      {(saveIsNewer || syncIsNewer || saveBlocked) && (
        <div className="tiwi-error" role="alert">
          <strong>{saveBlocked ? t.app.saveNoRoom : t.app.saveNewer}</strong>
        </div>
      )}
      {workspaceStatus !== 'ok' && (
        <div className="tiwi-error" role="alert">
          <strong>
            <StatusIcon name={workspaceStatus === 'conflict' ? 'warning' : 'error'} />
            {workspaceStatus === 'conflict' ? t.app.workspaceConflict : t.app.workspaceUnwritten}
          </strong>
          <span>{workspaceStatus === 'conflict' ? t.app.workspaceConflictBody : t.app.workspaceUnwrittenBody}</span>
          <div className="kb-row">
            {workspaceStatus === 'conflict' && (
              <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => void settleWorkspace('file')}>
                {t.app.workspaceUseFile}
              </button>
            )}
            <button type="button" className="tiwi-btn" onClick={() => void settleWorkspace('mine')}>
              {workspaceStatus !== 'conflict' && <Glyph name="refresh" />}
              {workspaceStatus === 'conflict' ? t.app.workspaceKeepMine : t.app.workspaceRetry}
            </button>
          </div>
        </div>
      )}
      {workspaceErrors.length > 0 && (
        <div className="tiwi-error" role="alert">
          <strong>
            <StatusIcon name="error" />
            {t.app.workspaceInvalid}
          </strong>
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
    </>
  );
  const hiddenToast = justHidden !== null && (
    <UndoToast key={justHidden} text={t.setAside.done} onUndo={async () => (showItems([justHidden]), true)} onClose={clearJustHidden} />
  );
  const panel = assistant && (
    <Assistant
      key={assistant.ref ? `${assistant.ref.courseId}:${assistant.ref.chapterId}` : ''}
      context={assistant}
      open={assistantOpen}
      onClose={() => setAssistantOpen(false)}
    />
  );

  // A study session takes the whole window: no menu, one thing at a time
  if (route.name === 'work')
    return (
      <div className="tiwi-shell" data-work data-assistant={assistant && assistantOpen ? 'open' : undefined} data-course={route.courseId}>
        <div className="tiwi-workspace">
          <main className="tiwi-page">
            {warnings}
            {renderMain()}
          </main>
        </div>
        {panel}
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        {assistant && !assistantOpen && (
          <button type="button" className="tiwi-btn kb-ask" onClick={() => setAssistantOpen(true)}>
            <Glyph name="assistant" />
            <span>{t.assistant.ask}</span>
          </button>
        )}
        <FormulaDrawer open={formulaOpen} course={formulaCourse} onClose={() => setFormulaOpen(false)} />
        {hiddenToast}
      </div>
    );

  return (
    <div className="tiwi-shell" data-focus={state.focusMode ? 'true' : 'false'} data-assistant={assistant && assistantOpen ? 'open' : undefined} data-course={activeCourseId ?? undefined}>
      <Sidebar route={route} onOpenSearch={() => setPaletteOpen(true)} />

      <div className="tiwi-workspace">
        <header className="tiwi-header">
          <div className="tiwi-header-top">
            <a href="#/" className="kb-phone-only tiwi-brand-mini" aria-label="Tiwi">
              <TiwiMark height={20} label="" />
            </a>
            <nav className="tiwi-crumbs" aria-label={t.app.breadcrumb}>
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
            <div className="tiwi-header-actions">
              <button type="button" className="tiwi-btn tiwi-btn-quiet kb-phone-only" onClick={() => setPaletteOpen(true)} aria-label={t.common.search}>
                <Glyph name="search" />
              </button>
              {assistant && (
                <button type="button" className="tiwi-btn tiwi-btn-quiet" onClick={() => setAssistantOpen((o) => !o)} aria-pressed={assistantOpen}>
                  <Glyph name="assistant" />
                  <span className="kb-narrow-sr">{t.assistant.ask}</span>
                </button>
              )}
              {route.name === 'chapter' && <ReadingMenu />}
              {activeCourse?.formulaSheetMarkdown && (
                <button type="button" className="tiwi-btn tiwi-btn-quiet" onClick={() => setFormulaOpen(true)} title={t.app.formulaSheetTitle} aria-label={t.app.openFormulaSheet}>
                  <Glyph name="formulas" />
                </button>
              )}
              <button
                type="button"
                className="tiwi-btn tiwi-btn-quiet"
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

        <main className="tiwi-page">
          <HeaderSlot.Provider value={headerSlot}>
          {warnings}
          {!(workspaceErrors.length > 0 && !courses.length && route.name === 'hub') && renderMain()}
          </HeaderSlot.Provider>
        </main>
      </div>

      {panel}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <FormulaDrawer open={formulaOpen} course={formulaCourse} onClose={() => setFormulaOpen(false)} />

      <div role="status">
        {removed !== null && (
          <UndoToast key={removed} text={fmt(t.courseForm.removed, { title: removed })} onUndo={undoImport} onClose={closeToast} />
        )}
        {hiddenToast}
      </div>

      <nav className="tiwi-tabbar" aria-label={t.app.mobileQuickNav}>
        {entries.map((e) => (
          <a key={e.id} href={e.href} aria-current={e.current}>
            <Glyph name={e.glyph} />
            <span>{e.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
