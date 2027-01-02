import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { FlashcardDeck } from '../components/FlashcardDeck';
import { ActivityGlyph, Chip, Glyph, GlyphName, PageHeader, StatusIcon } from '../components/Tiwi';
import { RichContent, RichInline } from '../components/RichContent';
import { figuresFor } from '../figures';
import { simulatorsFor } from '../simulators/registry';
import { LabsTab } from '../components/LabsTab';
import { EditOwnChapter, hasDraft } from '../components/OwnChapter';
import { readingMinutes } from '../store/catalogEdit';
import { lessonShown, placeKey, placeToRestore } from '../utils/readingPlace';
import { SectionBody } from '../components/SectionBody';
import { ProfSims } from '../components/ProfSims';
import { labsFor, profSimsFor } from '../data/labs';
import { ItemActions, NotUseful } from '../components/ItemActions';
import { hiddenIn } from '../store/hidden';
import { fmt, useI18n } from '../i18n';
import { declinedAssistant } from '../assistant/Handoff';
import { setOnScreen } from '../assistant/screen';
import { PdfButton } from '../components/PdfButton';
import { chapterPaper, printDocument } from '../utils/printDocument';
import { ForYou } from '../engine/ForYou';
import { RegenerateSheet } from '../engine/Regenerate';
import { TextStyle, useTextStyle } from '../engine/TextStyle';
import { Listen } from '../engine/Listen';
import { Assisted } from '../exercises/Assisted';
import { MarkByAssistant } from '../web/MarkByAssistant';
import { OwnAnswer } from '../exercises/OwnAnswer';
import { TalkAbout } from '../web/TalkAbout';
import { useCourseCatalog } from '../store/courseStore';
import { cardKey, ExerciseGrade, exerciseKey, quizKey, sectionKey, StudyPersistedState, useStudyStore } from '../store/useStudyStore';
import { Chapter, ChapterTab, CourseMeta, QuizQuestion } from '../types/course';
import { routeToHash } from '../utils/router';
import { questionsBySection } from '../utils/sectionQuestions';
import { NotesTab } from './NotesTab';
import { sourceLink } from '../utils/sourceLink';

interface ChapterViewProps {
  course: CourseMeta;
  chapter: Chapter;
  tab: ChapterTab;
  section?: string;
  /** The formula sheet opens from the header of the app. */
  onOpenFormula: () => void;
}

/** Brings the current tab into its scrolling row, without moving the page. */
const showTab = (tab: HTMLElement | null) => {
  const row = tab?.parentElement;
  if (row) row.scrollLeft = tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
};

export function ChapterView({ course, chapter, tab, section }: ChapterViewProps) {
  const { t } = useI18n();
  const {
    state,
    recordQuizAnswer,
    gradeExercise,
    setLastVisited,
    getChapterStats,
    showItems,
  } = useStudyStore();

  const [bookmark, setBookmark] = useState(() => {
    const visit = state.lastVisited;
    return visit?.courseId === course.id && visit.chapterId === chapter.id ? visit.section : undefined;
  });
  const [pdf, setPdf] = useState<File | null>(null);
  const { engine, isEngineCourse } = useCourseCatalog();
  // Typed into a course of the engine: the engine holds no text of it
  const typedInEngine = isEngineCourse(course.id) && !!chapter.handWritten;
  // The assistant finished a chapter while the student was typing it: their text stays within reach
  const [draftHere] = useState(() => isEngineCourse(course.id) && hasDraft(course.id, chapter.id));
  const assisted = engine.connected && isEngineCourse(course.id) && !typedInEngine;

  useEffect(() => {
    setLastVisited({
      courseId: course.id,
      chapterId: chapter.id,
      tab,
      section: bookmark,
      label: `${String(chapter.num).padStart(2, '0')}. ${chapter.title}`,
    });
  }, [course.id, chapter.id, chapter.num, chapter.title, tab, bookmark, setLastVisited]);

  const stats = getChapterStats(chapter);
  // Written by hand, a chapter has the length of what was typed
  const readFor = chapter.handWritten ? readingMinutes(chapter) : chapter.estimatedMinutes;

  const chapterIdx = course.chapters.findIndex((c) => c.id === chapter.id);
  const prevChapter = chapterIdx > 0 ? course.chapters[chapterIdx - 1] : null;
  const nextChapter = chapterIdx >= 0 && chapterIdx < course.chapters.length - 1 ? course.chapters[chapterIdx + 1] : null;

  const sims = simulatorsFor(chapter);
  const profSims = profSimsFor(course.id, chapter.id);
  const labs = labsFor(course.id, chapter.id);

  const tabs: { id: ChapterTab; label: string; glyph: GlyphName; count?: number; show: boolean }[] = [
    { id: 'study', glyph: 'syllabus', label: t.chapter.tabStudy, count: chapter.sections.length, show: true },
    { id: 'flashcards', glyph: 'flashcards', label: t.chapter.tabFlashcards, count: chapter.flashcards.length, show: chapter.flashcards.length > 0 },
    { id: 'quiz', glyph: 'quiz', label: t.chapter.tabQuiz, count: chapter.quiz.length, show: chapter.quiz.length > 0 },
    { id: 'exercises', glyph: 'exercises', label: t.chapter.tabExercises, count: chapter.exercises.length || undefined, show: assisted || chapter.exercises.length > 0 },
    {
      id: 'sims',
      glyph: 'simulator',
      label: t.chapter.tabSims,
      count: sims.length + profSims.length,
      show: sims.length + profSims.length > 0,
    },
    { id: 'labs', glyph: 'lab', label: t.chapter.tabLabs, count: labs.length, show: labs.length > 0 },
    { id: 'glossary', glyph: 'glossary', label: t.chapter.tabGlossary, count: chapter.glossary.length, show: chapter.glossary.length > 0 },
    { id: 'notes', glyph: 'notes', label: t.chapter.tabNotes, count: Object.keys(state.highlights).filter((k) => k.startsWith(`${course.id}:${chapter.id}:`)).length || undefined, show: true },
  ];

  // Eight views, three places: read, practise, write
  const groups = (
    [
      { id: 'read', label: t.chapter.groupRead, tabs: ['study', 'sims', 'labs', 'glossary'] },
      { id: 'practise', label: t.chapter.groupPractise, tabs: ['exercises', 'flashcards', 'quiz'] },
      { id: 'notes', label: t.chapter.tabNotes, tabs: ['notes'] },
    ] as { id: string; label: string; tabs: ChapterTab[] }[]
  ).map((g) => ({ ...g, views: g.tabs.flatMap((id) => tabs.filter((x) => x.id === id && x.show)) }));
  const group = groups.find((g) => g.tabs.includes(tab)) ?? groups[0];
  const hrefOf = (id: ChapterTab) => routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: id });

  const hiddenHere = hiddenIn(state.hidden, course.id, chapter.id);
  const deckCards = useMemo(
    () =>
      chapter.flashcards.map((c) => ({
        key: cardKey(course.id, chapter.id, c.id),
        q: c.q,
        a: c.a,
        tag: c.tag,
      })),
    [chapter.flashcards, chapter.id, course.id]
  );

  return (
    <>
      <PageHeader
        title={chapter.title}
        lead={
          <>
            <RichInline text={chapter.summary} />
            <span className="kb-meta kb-caption">
              {course.code} · {t.common.chapterShort} {String(chapter.num).padStart(2, '0')}
              {readFor ? ` · ${fmt(t.chapter.minRead, { n: readFor })}` : ''}
              {` · ${fmt(t.chapter.progressPct, { pct: stats.pct })}`}
            </span>
          </>
        }
        tabs={
          <nav className="tiwi-tabs" aria-label={t.chapter.chapterSectionsAria}>
            {groups
              .filter((g) => g.views.length)
              .map((g) => {
                const glyph: GlyphName = g.id === 'read' ? 'read' : g.id === 'practise' ? 'exercises' : 'notes';
                return (
                  <a key={g.id} href={hrefOf(g.views[0].id)} className="tiwi-tab" ref={group.id === g.id ? showTab : undefined} aria-current={group.id === g.id ? 'page' : undefined}>
                    <Glyph name={glyph} />
                    <span>{g.label}</span>
                  </a>
                );
              })}
          </nav>
        }
      />

      {group.views.length + (assisted && group.id === 'practise' ? 1 : 0) > 1 && (
        <div className="tiwi-filters" role="group" aria-label={group.label}>
          {group.views.map((v) => (
            <button key={v.id} type="button" aria-pressed={tab === v.id} onClick={() => (window.location.hash = hrefOf(v.id))}>
              <Glyph name={v.glyph} /> {v.label}
              {v.count !== undefined && <span className="kb-num kb-caption"> {v.count}</span>}
            </button>
          ))}
          {assisted && group.id === 'practise' && (
            <button type="button" onClick={() => setOnScreen({ talk: 'recall' })}>
              <Glyph name="assistant" /> {t.chapter.explain}
            </button>
          )}
        </div>
      )}

      {hiddenHere.length > 0 && (
        <p className="kb-caption kb-narrow">
          {fmt(t.setAside.count, { n: hiddenHere.length })} · <button type="button" className="kb-link kb-tap" onClick={() => showItems(hiddenHere)}>{t.setAside.show}</button>
        </p>
      )}

      {/* A prepared synthesis stays readable without the assistant */}
      {tab === 'study' && engine.present && !typedInEngine && (
        <div key={`for-you:${course.id}:${chapter.id}`} className="kb-stack kb-narrow">
          <div className="kb-row">
            <ForYou courseId={course.id} chapterId={chapter.id} title={chapter.title} kicker={`${course.code} · ${t.common.chapterShort} ${String(chapter.num).padStart(2, '0')}`} />
            {assisted && <RegenerateSheet courseId={course.id} chapterId={chapter.id} />}
          </div>
          {assisted && engine.voice && <Listen courseId={course.id} chapterId={chapter.id} />}
        </div>
      )}

      {tab === 'study' && !engine.present && !declinedAssistant() && (
        <div className="kb-narrow">
          <TalkAbout key={`${course.id}:${chapter.id}`} chapter={chapter} />
        </div>
      )}

      {tab === 'study' && (chapter.handWritten || draftHere) && (
        <EditOwnChapter key={`own:${course.id}:${chapter.id}`} course={course} chapter={chapter} note={chapter.handWritten ? undefined : t.ownChapter.draftOver} />
      )}

      {tab === 'study' && (
        <StudyTab
          key={`${course.id}:${chapter.id}`}
          course={course}
          chapter={chapter}
          section={section}
          bookmark={bookmark}
          sectionsRead={stats.sectionsRead}
          onBookmark={setBookmark}
          documents={<ChapterDocuments chapter={chapter} pdf={pdf} onPdf={setPdf} />}
          prevChapter={prevChapter}
          nextChapter={nextChapter}
        />
      )}

      {tab === 'notes' && <NotesTab key={`${course.id}:${chapter.id}`} chapter={chapter} />}

      {tab === 'flashcards' && <FlashcardDeck key={`${course.id}:${chapter.id}`} cards={deckCards} defaultFilter="all" />}

      {tab === 'quiz' && (
        <QuizTab
          key={`${course.id}:${chapter.id}`}
          course={course}
          chapter={chapter}
          quizResults={state.quizResults}
          onAnswer={(qId, ok) => recordQuizAnswer(course.id, chapter.id, qId, ok)}
        />
      )}

      {tab === 'exercises' && assisted && (
        <div className="kb-stack kb-narrow">
          <Assisted key={`${course.id}:${chapter.id}`} course={course} chapter={chapter} />
          {chapter.exercises.length > 0 && (
            <details className="tiwi-disclosure">
              <summary>{t.chapter.courseExercises}</summary>
              <ExercisesTab course={course} chapter={chapter} state={state} onGrade={(exId, grade) => gradeExercise(course.id, chapter.id, exId, grade)} />
            </details>
          )}
        </div>
      )}

      {tab === 'exercises' && chapter.exercises.length > 0 && !assisted && (
        <ExercisesTab
          key={`${course.id}:${chapter.id}`}
          course={course}
          chapter={chapter}
          state={state}
          onGrade={(exId, grade) => gradeExercise(course.id, chapter.id, exId, grade)}
        />
      )}

      {tab === 'sims' && (
        <div className="kb-stack">
          {sims.length + profSims.length > 1 && (
            <div className="sim-row">
              {sims.map((s) => (
                <button key={s.id} type="button" onClick={() => document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth' })}>
                  {s.title}
                </button>
              ))}
              {profSims.length > 0 && (
                <button type="button" onClick={() => document.getElementById('prof-sims')?.scrollIntoView({ behavior: 'smooth' })}>
                  {fmt(t.chapter.profSimsBtn, { n: profSims.length })}
                </button>
              )}
            </div>
          )}
          {sims.map((s) => <div key={s.id} id={s.id}>{s.render()}</div>)}
          {profSims.length > 0 && <div id="prof-sims"><ProfSims key={`${course.id}:${chapter.id}`} sims={profSims} /></div>}
        </div>
      )}

      {tab === 'labs' && labs.length > 0 && <LabsTab key={`${course.id}:${chapter.id}`} labs={labs} />}

      {tab === 'glossary' && <GlossaryTab key={`${course.id}:${chapter.id}`} items={chapter.glossary} />}
    </>
  );
}

function ChapterDocuments({ chapter, pdf, onPdf }: {
  chapter: Chapter;
  pdf: File | null;
  onPdf: (pdf: File | null) => void;
}) {
  const { t } = useI18n();
  const picker = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!pdf) return;
    const href = URL.createObjectURL(pdf);
    setUrl(href);
    return () => URL.revokeObjectURL(href);
  }, [pdf]);

  return (
    <details className="tiwi-disclosure">
      <summary>{t.chapter.originalDocuments}</summary>
      <div className="kb-stack">
        {chapter.sources.map((source, i) => {
          const link = sourceLink(source);
          return link ? <a key={i} className="kb-link" href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a> : <p key={i} className="tiwi-page-lead">{source}</p>;
        })}
        <p className="tiwi-page-lead kb-caption">{t.chapter.localPdf}</p>
        {pdf ? (
          <div className="kb-row">
            <a className="kb-link" href={url} target="_blank" rel="noopener noreferrer">{pdf.name}</a>
            <button type="button" className="tiwi-btn tiwi-btn-danger" onClick={() => onPdf(null)}><Glyph name="delete" /><span>{t.chapter.removePdf}</span></button>
          </div>
        ) : (
          <div>
            <input ref={picker} type="file" hidden accept="application/pdf" onChange={(e) => {
              const file = e.target.files?.[0];
              if (file?.type === 'application/pdf') onPdf(file);
            }} />
            <button type="button" className="tiwi-btn" onClick={() => picker.current?.click()}><Glyph name="upload" /><span>{t.chapter.attachPdf}</span></button>
          </div>
        )}
      </div>
    </details>
  );
}

/**
 * Runs once the page has its final height: the header of the app is filled just after the view,
 * and a reading font that loads late moves the text. Returns the cancel function.
 */
function afterLayout(run: () => void) {
  let live = true;
  const frame = requestAnimationFrame(() => {
    void document.body.offsetHeight; // starts the font loads that this layout needs
    void document.fonts.ready.then(() => live && run());
  });
  return () => {
    live = false;
    cancelAnimationFrame(frame);
  };
}

/* ---------- Study Tab ---------- */
function StudyTab({
  course,
  chapter,
  section,
  bookmark,
  sectionsRead,
  onBookmark,
  documents,
  prevChapter,
  nextChapter,
}: {
  course: CourseMeta;
  chapter: Chapter;
  section?: string;
  bookmark?: string;
  sectionsRead: number;
  onBookmark: (id: string) => void;
  documents: React.ReactNode;
  prevChapter: Chapter | null;
  nextChapter: Chapter | null;
}) {
  const { t, lang } = useI18n();
  const { state, toggleSectionRead, setReading, gradeExercise } = useStudyStore();
  const stepped = state.reading.stepped;
  const last = chapter.sections.length - 1;
  const isRead = (id: string) => !!state.readSections[sectionKey(course.id, chapter.id, id)];
  const savedAt = placeKey(course.id, chapter.id);
  const [place] = useState(() => placeToRestore(savedAt, section));
  const [current, setCurrent] = useState(() => {
    const asked = chapter.sections.findIndex((s) => s.id === (section ?? bookmark ?? place?.[0]));
    return asked >= 0 ? asked : Math.max(0, chapter.sections.findIndex((s) => !isRead(s.id)));
  });
  const top = useRef<HTMLDivElement>(null);
  const chapterHref = (id: string, tab: ChapterTab = 'study') => routeToHash({ name: 'chapter', courseId: course.id, chapterId: id, tab });

  const goTo = (i: number) => {
    if (i < 0 || i > last) return;
    const id = chapter.sections[i].id;
    window.history.replaceState(null, '', routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'study', section: id }));
    setCurrent(i);
    if (stepped) requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: 'auto', block: 'start' }));
    else document.getElementById(`sec-${id}`)?.scrollIntoView();
  };

  // Explicit links (including notes) win over the saved position.
  useEffect(() => {
    const i = chapter.sections.findIndex((s) => s.id === section);
    if (i < 0) return;
    setCurrent(i);
    return afterLayout(() => document.getElementById(`sec-${section}`)?.scrollIntoView());
    // Not on `chapter`: setting an item aside makes a new one, and the page must stay where it is
  }, [chapter.id, section]);

  useEffect(() => {
    const id = chapter.sections[current]?.id;
    if (id) onBookmark(id);
  }, [chapter, current, onBookmark]);

  // Restore only on entry or a change of mode, never while the student scrolls.
  useEffect(() => {
    if (stepped || !top.current) return;
    const sections = Array.from(top.current.querySelectorAll<HTMLElement>('.kb-section'));
    const observer = new IntersectionObserver(() => {
      const first = sections.findIndex((node) => node.getBoundingClientRect().bottom > 100);
      const visible = first < 0 ? sections.length - 1 : first;
      if (visible < 0) return;
      setCurrent(visible);
      const route = { name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'study', section: chapter.sections[visible].id } as const;
      const hash = routeToHash(route);
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    }, { rootMargin: '-100px 0px 0px' });
    // The observer starts after the move, so it never records the position before it.
    const cancel = afterLayout(() => {
      if (current > 0) sections[current]?.scrollIntoView();
      sections.forEach((node) => observer.observe(node));
    });
    return () => {
      cancel();
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, course.id, stepped]);

  // A reload comes back to the same line. Declared last: it moves after the jumps to the top of a section above.
  useEffect(() => {
    let timer = 0;
    const save = () => {
      timer = 0;
      const sections = Array.from(top.current?.querySelectorAll<HTMLElement>('.kb-section') ?? []);
      const node = sections.find((s) => s.getBoundingClientRect().bottom > 100);
      if (!node) return;
      const box = node.getBoundingClientRect();
      try {
        localStorage.setItem(savedAt, JSON.stringify([node.id.slice('sec-'.length), Math.max(0, -box.top / box.height)]));
      } catch {
        // A full storage: only the place is lost
      }
    };
    const onScroll = () => {
      timer ||= window.setTimeout(save, 200);
    };
    const onLeave = () => {
      if (!timer) return;
      clearTimeout(timer);
      save();
    };
    lessonShown();
    const cancel = afterLayout(() => {
      const node = place && place[1] > 0 && place[0] === chapter.sections[current]?.id && document.getElementById(`sec-${place[0]}`);
      if (node) {
        const box = node.getBoundingClientRect();
        window.scrollBy(0, box.top + place[1] * box.height);
      }
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('pagehide', onLeave);
    });
    return () => {
      cancel();
      clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onLeave);
    };
    // On entry only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Left and right arrows
  const go = useRef(goTo);
  go.current = goTo;
  useEffect(() => {
    if (!stepped) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || (e.target as Element).closest?.('input, textarea, select, [role=dialog], pre, .fig-scroll')) return;
      if (e.key === 'ArrowRight') go.current(current + 1);
      if (e.key === 'ArrowLeft') go.current(current - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stepped, current]);

  const sectionFigures = useMemo(
    () => Object.fromEntries(chapter.sections.map((s) => [s.id, figuresFor(course.id, chapter.id, s.id)])),
    [chapter, course.id]
  );

  const safeCurrent = Math.min(current, Math.max(0, last));
  const shown = stepped ? (chapter.sections[safeCurrent] ? [chapter.sections[safeCurrent]] : []) : chapter.sections;

  const { engine, isEngineCourse } = useCourseCatalog();
  const style = useTextStyle(course.id, chapter.id, engine.present && isEngineCourse(course.id) && !chapter.handWritten);
  const [styling, setStyling] = useState(false);
  const job = style.view?.job;

  return (
    <div className="tiwi-study">
      <div ref={top} className="kb-study-main">
        {chapter.sections.length > 0 && (
          <nav className="tiwi-sync-strip" aria-label={t.chapter.sectionsAria}>
            <strong>{fmt(t.chapter.sectionsRead, { read: sectionsRead, total: last + 1 })}</strong>
            <span className="kb-row">
              <PdfButton
                name={`${course.code} - ${chapter.title}`}
                label={t.paper.open}
                className="kb-link kb-touch"
                icon={<Glyph name="sheet" />}
                build={() => printDocument([chapterPaper(course, chapter, style.view?.sections, t.common.chapterShort)], lang, t.paper)}
              />
              {engine.connected && style.view && (
                <button type="button" className="kb-link kb-touch" aria-expanded={styling} onClick={() => setStyling((o) => !o)}>{t.style.open}</button>
              )}
              <button type="button" className="kb-link kb-touch" onClick={() => setReading({ stepped: !stepped })}>
                {stepped ? t.chapter.continuous : t.chapter.stepped}
              </button>
            </span>
          </nav>
        )}
        {engine.connected && styling && style.view && <TextStyle style={style} onClose={() => setStyling(false)} />}
        {engine.connected && job && <p className={job.error ? 'tiwi-error' : 'kb-caption'} role="status">{job.error ? fmt(t.style.failed, { error: job.error }) : fmt(t.style.writing, { done: job.done, total: job.total })}</p>}
        {style.view?.sections && (!styling || !engine.connected) && (
          <p className="kb-caption">
            {t.style.applied} <button type="button" className="kb-link kb-tap" onClick={() => void style.restore()}>{t.style.original}</button>
          </p>
        )}

        {shown.map((sec, i) => {
          const read = isRead(sec.id);
          return (
            <section key={sec.id} id={`sec-${sec.id}`} className="kb-section">
              <p className="tiwi-page-lead kb-caption">{fmt(t.chapter.sectionOf, { cur: (stepped ? safeCurrent : i) + 1, total: last + 1 })}</p>
              <div className="kb-row kb-split">
                <h2 className="kb-heading">{sec.title}</h2>
                {read && <Chip tone="ok" icon="read">{t.chapter.read}</Chip>}
              </div>

              <SectionBody chapter={chapter} section={sec} markdown={style.view?.sections?.[sec.id]} figures={sectionFigures[sec.id]} simHref={chapterHref(chapter.id, 'sims')} />
              {sec.exerciseIds?.map((id) => {
                const ex = chapter.exercises.find((e) => e.id === id);
                if (!ex) return null;
                const key = exerciseKey(course.id, chapter.id, id);
                return (
                  <details key={id} className="tiwi-disclosure kb-practice">
                    <summary>{t.chapter.tabExercises} · {ex.title}</summary>
                    <ExerciseCard at={{ courseId: course.id, chapterId: chapter.id }} ex={ex} solved={!!state.exercisesDone[key]} grade={state.exerciseGrades[key]?.grade}
                      onGrade={(grade) => gradeExercise(course.id, chapter.id, id, grade)} />
                  </details>
                );
              })}
              <QuickQuestion course={course} chapter={chapter} sectionId={sec.id} />

              <div className="kb-row kb-split kb-section-foot">
                {stepped ? (
                  <>
                    <button type="button" className="tiwi-btn" disabled={current === 0} onClick={() => goTo(current - 1)}>
                      <Glyph name="prev" />
                      <span>{t.common.previous}</span>
                    </button>
                    {read && (
                      <button type="button" className="kb-link kb-touch" onClick={() => toggleSectionRead(course.id, chapter.id, sec.id)}>
                        {t.chapter.markUnread}
                      </button>
                    )}
                    <button
                      type="button"
                      className="tiwi-btn tiwi-btn-primary"
                      disabled={read && current === last}
                      onClick={() => {
                        if (!read) toggleSectionRead(course.id, chapter.id, sec.id);
                        goTo(current + 1);
                      }}
                    >
                      <span>{current === last ? (read ? t.chapter.chapterRead : t.chapter.finishChapter) : read ? t.chapter.nextSection : t.chapter.readNextSection}</span>
                      <Glyph name="next" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={read ? 'tiwi-btn' : 'tiwi-btn tiwi-btn-primary'}
                    onClick={() => toggleSectionRead(course.id, chapter.id, sec.id)}
                  >
                    <Glyph name="read" />
                    <span>{read ? t.chapter.markUnread : t.chapter.markRead}</span>
                  </button>
                )}
              </div>
            </section>
          );
        })}

        {(!stepped || chapter.sections.length === 0 || current === last) && (
          <div className="tiwi-pager">
            {prevChapter ? (
              <a href={chapterHref(prevChapter.id)}>
                <Glyph name="prev" />
                <span>{t.common.previous} : {String(prevChapter.num).padStart(2, '0')}. {prevChapter.title}</span>
              </a>
            ) : (
              <span />
            )}
            {nextChapter ? (
              <a href={chapterHref(nextChapter.id)}>
                <span>{t.common.next} : {String(nextChapter.num).padStart(2, '0')}. {nextChapter.title}</span>
                <Glyph name="next" />
              </a>
            ) : (
              <a href={routeToHash({ name: 'course', courseId: course.id })}>
                <Glyph name="back" />
                <span>{t.chapter.backToSyllabus}</span>
              </a>
            )}
          </div>
        )}
      </div>

      <aside className="tiwi-toc kb-toc" aria-label={t.chapter.onThisPage}>
        <h2 className="tiwi-nav-label">{t.chapter.inChapter}</h2>
        {chapter.sections.map((sec, i) => (
          <a
            key={sec.id}
            href={routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'study', section: sec.id })}
            className="tiwi-toc-item"
            aria-current={i === current ? 'location' : undefined}
            data-read={isRead(sec.id) ? 'true' : undefined}
            onClick={(e) => {
              e.preventDefault();
              goTo(i);
            }}
          >
            <span className="kb-nav-text">{i + 1}. {sec.title}</span>
            {isRead(sec.id) && (
              <span className="tiwi-nav-note" title={t.chapter.read}>
                <Glyph name="read" />
                <span className="kb-sr">{t.chapter.read}</span>
              </span>
            )}
          </a>
        ))}
        <details className="tiwi-disclosure">
          <summary>{t.chapter.revisionSheet}</summary>
          <div className="tiwi-sheet">
            <p className="kb-plain"><RichInline text={chapter.summary} /></p>
            {chapter.sections.map((sec) => sec.keyPoints?.length ? (
              <div key={sec.id}>
                <strong>{sec.title}</strong>
                <ul>{sec.keyPoints.map((point, i) => <li key={i}><RichInline text={point} /></li>)}</ul>
              </div>
            ) : null)}
          </div>
        </details>
        {documents}
        <h2 className="tiwi-nav-label">{t.course.syllabus}</h2>
        {course.chapters.map((ch) => (
          <a key={ch.id} className="tiwi-toc-item" href={chapterHref(ch.id)} aria-current={ch.id === chapter.id ? 'page' : undefined}>
            <span className="kb-num">{String(ch.num).padStart(2, '0')}</span>
            <span className="kb-nav-text">{ch.title}</span>
          </a>
        ))}
        <details className="tiwi-disclosure">
          <summary>{t.chapter.nextPractice}</summary>
          <div className="kb-stack">
            {chapter.flashcards.length > 0 && (
              <a className="kb-link kb-touch" href={chapterHref(chapter.id, 'flashcards')}>
                <Glyph name="flashcards" />
                <span>{t.chapter.tabFlashcards}</span>
              </a>
            )}
            {chapter.quiz.length > 0 && (
              <a className="kb-link kb-touch" href={chapterHref(chapter.id, 'quiz')}>
                <Glyph name="quiz" />
                <span>{t.chapter.tabQuiz}</span>
              </a>
            )}
            <a className="kb-link kb-touch" href="#/review">
              <Glyph name="review" />
              <span>{t.app.dailyReview}</span>
            </a>
            <a className="kb-link kb-touch" href={routeToHash({ name: 'course-exam', courseId: course.id })}>
              <Glyph name="mock-exam" />
              <span>{t.course.mockExam}</span>
            </a>
          </div>
        </details>
      </aside>
    </div>
  );
}

/** Authored checks stay in order. Legacy chapters get one relevant question at a time. */
function QuickQuestion({ course, chapter, sectionId }: { course: CourseMeta; chapter: Chapter; sectionId: string }) {
  const { t } = useI18n();
  const { state, recordQuizAnswer } = useStudyStore();
  const [questions] = useState(() => {
    const list = questionsBySection(chapter)[sectionId] ?? [];
    if (!list.length || chapter.sections.find((s) => s.id === sectionId)?.questionIds) return list;
    return [list.find((q) => !state.quizResults[quizKey(course.id, chapter.id, q.id)]?.correct) ?? list[0]];
  });
  const shown = questions.filter((q) => chapter.quiz.some((x) => x.id === q.id));
  if (!shown.length) return null;
  return (
    <details className="tiwi-check kb-practice kb-quick">
      <summary>{t.chapter.checkUnderstanding}</summary>
      {shown.map((question) => (
        <QuizCard
          key={question.id}
          report={<ItemActions courseId={course.id} chapterId={chapter.id} id={question.id} kind="quiz" />}
          question={question}
          index={chapter.quiz.indexOf(question) + 1}
          previous={state.quizResults[quizKey(course.id, chapter.id, question.id)]}
          onGrade={(ok) => recordQuizAnswer(course.id, chapter.id, question.id, ok)}
        />
      ))}
    </details>
  );
}

/* ---------- Quiz Tab ---------- */
function QuizTab({
  course,
  chapter,
  quizResults,
  onAnswer,
}: {
  course: CourseMeta;
  chapter: Chapter;
  quizResults: Record<string, { correct: boolean; attempts: number }>;
  onAnswer: (qId: string, correct: boolean) => void;
}) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<'all' | 'missed' | 'unanswered'>('all');

  const items = chapter.quiz.filter((q) => {
    const res = quizResults[quizKey(course.id, chapter.id, q.id)];
    if (filter === 'missed') return res && !res.correct;
    if (filter === 'unanswered') return !res;
    return true;
  });

  const correctCount = chapter.quiz.filter((q) => quizResults[quizKey(course.id, chapter.id, q.id)]?.correct).length;

  const filters = [
    ['all', fmt(t.chapter.filterAll, { n: chapter.quiz.length })],
    ['missed', t.chapter.filterMissed],
    ['unanswered', t.chapter.filterUnanswered],
  ] as const;

  return (
    <div className="kb-stack kb-narrow">
      <div className="kb-row kb-split">
        <div className="tiwi-keys">
          {filters.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
        <span className="kb-num kb-caption">{fmt(t.chapter.correctOf, { ok: correctCount, total: chapter.quiz.length })}</span>
      </div>

      {items.length === 0 ? (
        <div className="tiwi-empty">{t.chapter.noQuizMatch}</div>
      ) : (
        items.map((q) => (
          <QuizCard
            key={q.id}
            report={<ItemActions courseId={course.id} chapterId={chapter.id} id={q.id} kind="quiz" />}
            question={q}
            index={chapter.quiz.indexOf(q) + 1}
            previous={quizResults[quizKey(course.id, chapter.id, q.id)]}
            onGrade={(ok) => onAnswer(q.id, ok)}
          />
        ))
      )}
    </div>
  );
}

export function QuizCard({
  question,
  index,
  previous,
  onGrade,
  report,
}: {
  report?: ReactNode;
  question: QuizQuestion;
  index: number;
  previous?: { correct: boolean; attempts: number };
  onGrade: (correct: boolean) => void;
}) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<number[]>([]);
  const [tfChoice, setTfChoice] = useState<boolean | null>(null);
  const [shortDraft, setShortDraft] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [localOk, setLocalOk] = useState<boolean | null>(null);

  const isMulti = question.type === 'mcq' && Array.isArray(question.answer);

  const checkMcq = () => {
    if (question.type !== 'mcq' || !selected.length) return;
    const expected = Array.isArray(question.answer) ? question.answer : [question.answer];
    const ok = expected.length === selected.length && expected.every((v) => selected.includes(v));
    setSubmitted(true);
    setLocalOk(ok);
    onGrade(ok);
  };

  const checkTf = (choice: boolean) => {
    if (question.type !== 'tf') return;
    setTfChoice(choice);
    const ok = choice === question.answer;
    setSubmitted(true);
    setLocalOk(ok);
    onGrade(ok);
  };

  const selfGrade = (ok: boolean) => {
    setSubmitted(true);
    setLocalOk(ok);
    onGrade(ok);
  };

  /** How a proposed answer reads once the question is checked. */
  const verdict = (right: boolean, chosen: boolean) => (!submitted ? undefined : right ? 'correct' : chosen ? 'incorrect' : undefined);
  const verdictChip = (state?: 'correct' | 'incorrect') =>
    state === 'correct' ? (
      <Chip tone="ok" icon="corrected">{t.chapter.answerRight}</Chip>
    ) : state === 'incorrect' ? (
      <Chip tone="err" icon="error">{t.chapter.answerWrong}</Chip>
    ) : null;

  return (
    <article className="tiwi-check">
      <div className="kb-row kb-split">
        <span className="kb-caption">
          {fmt(t.chapter.questionNum, { n: index })} ·{' '}
          {question.type === 'mcq' ? (isMulti ? t.chapter.typeMulti : t.chapter.typeMcq) : question.type === 'tf' ? t.chapter.typeTf : t.chapter.typeShort}
        </span>
        {previous && (
          <Chip tone={previous.correct ? 'ok' : 'warn'} icon={previous.correct ? 'corrected' : 'revisit'}>
            {previous.correct ? t.chapter.passed : t.chapter.needsReview}
          </Chip>
        )}
      </div>

      <RichContent className="tiwi-syllabus-compact" markdown={question.q} />

      {question.type === 'mcq' && (
        <>
          <div className="kb-options">
            {question.options.map((opt, idx) => {
              const expected = Array.isArray(question.answer) ? question.answer : [question.answer];
              const isSelected = selected.includes(idx);
              const result = verdict(expected.includes(idx), isSelected);

              return (
                <button
                  key={idx}
                  type="button"
                  className="tiwi-option"
                  data-state={result}
                  aria-pressed={isSelected}
                  disabled={submitted}
                  onClick={() => {
                    if (isMulti) {
                      setSelected((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]));
                    } else {
                      setSelected([idx]);
                    }
                  }}
                >
                  <span className="kb-num">{String.fromCharCode(65 + idx)}.</span>
                  <span className="kb-grow"><RichInline text={opt} /></span>
                  {verdictChip(result)}
                </button>
              );
            })}
          </div>
          <div>
            {!submitted ? (
              <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={!selected.length} onClick={checkMcq}>
                {t.chapter.checkAnswer}
              </button>
            ) : (
              <button
                type="button"
                className="tiwi-btn"
                onClick={() => {
                  setSubmitted(false);
                  setSelected([]);
                  setLocalOk(null);
                }}
              >
                <Glyph name="refresh" />
                <span>{t.chapter.tryAgain}</span>
              </button>
            )}
          </div>
        </>
      )}

      {question.type === 'tf' && (
        <div className="kb-row">
          {[true, false].map((val) => {
            const label = val ? t.common.trueLabel : t.common.falseLabel;
            const result = verdict(val === question.answer, tfChoice === val);
            return (
              <button key={String(val)} type="button" className="tiwi-option" data-state={result} disabled={submitted} onClick={() => checkTf(val)}>
                {label}
                {verdictChip(result)}
              </button>
            );
          })}
          {submitted && (
            <button
              type="button"
              className="kb-link kb-touch"
              onClick={() => {
                setSubmitted(false);
                setTfChoice(null);
                setLocalOk(null);
              }}
            >
              <ActivityGlyph name="reset" />
              <span>{t.common.reset}</span>
            </button>
          )}
        </div>
      )}

      {question.type === 'short' && (
        <div className="kb-stack">
          <textarea
            className="tiwi-input kb-textarea"
            placeholder={t.chapter.shortPlaceholder}
            value={shortDraft}
            onChange={(e) => setShortDraft(e.target.value)}
          />
          {!submitted ? (
            <div>
              <button type="button" className="tiwi-btn" onClick={() => setSubmitted(true)}>
                {t.chapter.revealModel}
              </button>
            </div>
          ) : (
            <>
              <div className="tiwi-callout tiwi-ex tiwi-correction">
                <div className="tiwi-callout-label">{t.chapter.modelAnswer}</div>
                <RichContent className="tiwi-syllabus-compact" markdown={question.answer} />
              </div>
              {localOk === null && (
                <div className="kb-row">
                  <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => selfGrade(true)}>
                    <StatusIcon name="corrected" />
                    <span>{t.chapter.iGotIt}</span>
                  </button>
                  <button type="button" className="tiwi-btn" onClick={() => selfGrade(false)}>
                    <StatusIcon name="revisit" />
                    <span>{t.chapter.reviewAgain}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {submitted && (
        <div role="status" className={`tiwi-correction tiwi-callout ${localOk === true ? 'tiwi-tip' : localOk === false ? 'tiwi-warn' : 'tiwi-note'}`}>
          {localOk !== null && (
            <strong className="tiwi-callout-label">
              <StatusIcon name={localOk ? 'corrected' : 'revisit'} />
              {localOk ? t.chapter.passed : t.chapter.needsReview}
            </strong>
          )}
          <RichContent markdown={question.explain} />
        </div>
      )}
      {report}
    </article>
  );
}

/* ---------- Exercises Tab ---------- */
function ExercisesTab({
  course,
  chapter,
  state,
  onGrade,
}: {
  course: CourseMeta;
  chapter: Chapter;
  state: StudyPersistedState;
  onGrade: (exId: string, grade: ExerciseGrade | null) => void;
}) {
  return (
    <div className="kb-stack kb-narrow">
      {chapter.exercises.map((ex) => {
        const key = exerciseKey(course.id, chapter.id, ex.id);
        return (
          <ExerciseCard
            key={ex.id}
            at={{ courseId: course.id, chapterId: chapter.id }}
            ex={ex}
            solved={!!state.exercisesDone[key]}
            grade={state.exerciseGrades[key]?.grade}
            onGrade={(grade) => onGrade(ex.id, grade)}
          />
        );
      })}
    </div>
  );
}

const GRADES: ExerciseGrade[] = ['alone', 'help', 'failed'];

export function ExerciseCard({
  at,
  ex,
  solved,
  grade,
  onGrade,
  answering,
}: {
  at: { courseId: string; chapterId: string };
  ex: Chapter['exercises'][number];
  solved: boolean;
  grade?: ExerciseGrade;
  onGrade: (grade: ExerciseGrade | null) => void;
  /** The answer area is open: the exercise is the only thing on screen. */
  answering?: boolean;
}) {
  const { t } = useI18n();
  const [asked, setAsked] = useState(false);
  const [hintsShown, setHintsShown] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const { engine } = useCourseCatalog();

  const diffLabel = ex.difficulty === 'hard' ? t.chapter.diffHard : ex.difficulty === 'medium' ? t.chapter.diffMedium : t.chapter.diffEasy;
  const gradeLabels: Record<ExerciseGrade, string> = {
    alone: t.chapter.gradeAlone,
    help: t.chapter.gradeHelp,
    failed: t.chapter.gradeFailed,
  };

  const keys = (
    <div className="kb-stack kb-tight" role="group" aria-label={t.chapter.howDidItGo}>
        <span className="kb-caption">{t.chapter.howDidItGo}</span>
        <div className="tiwi-keys kb-keys-fit">
          {GRADES.map((g) => (
            <button key={g} type="button" aria-pressed={grade === g} onClick={() => onGrade(grade === g ? null : g)}>
              {gradeLabels[g]}
            </button>
          ))}
        </div>
      </div>
  );

  return (
    <article className="tiwi-card">
      <div className="kb-row kb-split">
        <div className="kb-stack kb-tight">
          <h3 className="kb-heading">{ex.title}</h3>
          <span className="kb-caption">{diffLabel} · {ex.source}</span>
        </div>
        {solved && !grade && <Chip tone="ok" icon="mastered">{t.chapter.solved}</Chip>}
      </div>

      <RichContent markdown={ex.statement} />

      <div className="kb-row">
        {hintsShown < ex.hints.length && (
          <button type="button" className="tiwi-btn" onClick={() => setHintsShown((h) => h + 1)}>
            <ActivityGlyph name="hint" />
            {fmt(t.chapter.revealHint, { cur: hintsShown + 1, total: ex.hints.length })}
          </button>
        )}
        <button type="button" className="tiwi-btn" aria-expanded={showSolution} onClick={() => setShowSolution((s) => !s)}>
          {showSolution ? t.chapter.hideSolution : t.chapter.showSolution}
        </button>
      </div>

      {hintsShown > 0 && (
        <div className="tiwi-callout tiwi-note">
          {ex.hints.slice(0, hintsShown).map((hint, i) => (
            <div key={i}>
              <strong>{fmt(t.chapter.hintNum, { n: i + 1 })}</strong> <RichInline text={hint} />
            </div>
          ))}
        </div>
      )}

      {showSolution && (
        <div className="tiwi-callout tiwi-ex tiwi-correction">
          <div className="tiwi-callout-label">{t.chapter.workedSolution}</div>
          <RichContent markdown={ex.solution} />
        </div>
      )}

      {engine.connected ? (
        <>
          {answering || asked ? (
            <OwnAnswer {...at} exercise={ex} helped={hintsShown > 0 || showSolution} onGrade={onGrade} />
          ) : (
            <div>
              <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => setAsked(true)}>{t.work.answer}</button>
            </div>
          )}
          <details className="tiwi-disclosure">
            <summary>{t.work.selfGrade}</summary>
            {keys}
          </details>
        </>
      ) : (
        <>
          {!engine.present && !declinedAssistant() && <MarkByAssistant {...at} exercise={ex} help={hintsShown > 0 || showSolution} />}
          {keys}
        </>
      )}
      <div><NotUseful {...at} id={ex.id} kind="exercise" /></div>
    </article>
  );
}

/* ---------- Glossary Tab ---------- */
export function GlossaryTab({ items }: { items: { id: string; term: string; def: string; badge?: string }[] }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = items.slice().sort((a, b) => a.term.localeCompare(b.term));
    if (!q) return sorted;
    return sorted.filter((i) => i.term.toLowerCase().includes(q) || i.def.toLowerCase().includes(q));
  }, [items, query]);

  return (
    <div className="kb-stack">
      <input
        type="search"
        className="tiwi-input kb-narrow"
        placeholder={t.chapter.glossaryPlaceholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {filtered.length === 0 ? (
        <div className="tiwi-empty">{fmt(t.chapter.noGlossaryMatch, { query })}</div>
      ) : (
        <div className="tiwi-syllabus kb-glossary">
          <table>
            <thead>
              <tr>
                <th>{t.chapter.glossaryTerm}</th>
                <th>{t.chapter.glossaryDef}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong><RichInline text={item.term} /></strong>
                    {item.badge && <> <span className="tiwi-chip tiwi-chip-muted">{item.badge}</span></>}
                  </td>
                  <td>
                    <RichContent className="tiwi-syllabus-compact" markdown={item.def} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
