import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Lightbulb, ScrollText } from 'lucide-react';
import { FlashcardDeck } from '../components/FlashcardDeck';
import { RichContent, RichInline } from '../components/RichContent';
import { figuresFor } from '../figures';
import { getSimulator, simulatorsFor } from '../simulators/registry';
import { LabsTab } from '../components/LabsTab';
import { HighlightArea } from '../components/Highlights';
import { ProfSims } from '../components/ProfSims';
import { labsFor, profSimsFor } from '../data/labs';
import { fmt, useI18n } from '../i18n';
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
  onOpenFormula: () => void;
}

export function ChapterView({ course, chapter, tab, section, onOpenFormula }: ChapterViewProps) {
  const { t } = useI18n();
  const {
    state,
    recordQuizAnswer,
    gradeExercise,
    setLastVisited,
    getChapterStats,
  } = useStudyStore();

  const [bookmark, setBookmark] = useState(() => {
    const visit = state.lastVisited;
    return visit?.courseId === course.id && visit.chapterId === chapter.id ? visit.section : undefined;
  });
  const [pdf, setPdf] = useState<File | null>(null);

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

  const chapterIdx = course.chapters.findIndex((c) => c.id === chapter.id);
  const prevChapter = chapterIdx > 0 ? course.chapters[chapterIdx - 1] : null;
  const nextChapter = chapterIdx >= 0 && chapterIdx < course.chapters.length - 1 ? course.chapters[chapterIdx + 1] : null;

  const sims = simulatorsFor(chapter);
  const profSims = profSimsFor(course.id, chapter.id);
  const labs = labsFor(course.id, chapter.id);

  const tabs: { id: ChapterTab; label: string; count?: number; show: boolean }[] = [
    { id: 'study', label: t.chapter.tabStudy, count: chapter.sections.length, show: true },
    { id: 'flashcards', label: t.chapter.tabFlashcards, count: chapter.flashcards.length, show: chapter.flashcards.length > 0 },
    { id: 'quiz', label: t.chapter.tabQuiz, count: chapter.quiz.length, show: chapter.quiz.length > 0 },
    { id: 'exercises', label: t.chapter.tabExercises, count: chapter.exercises.length, show: chapter.exercises.length > 0 },
    {
      id: 'sims',
      label: t.chapter.tabSims,
      count: sims.length + profSims.length,
      show: sims.length + profSims.length > 0,
    },
    { id: 'labs', label: t.chapter.tabLabs, count: labs.length, show: labs.length > 0 },
    { id: 'glossary', label: t.chapter.tabGlossary, count: chapter.glossary.length, show: chapter.glossary.length > 0 },
    { id: 'notes', label: t.chapter.tabNotes, count: Object.keys(state.highlights).filter((k) => k.startsWith(`${course.id}:${chapter.id}:`)).length || undefined, show: true },
  ];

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
    <div data-course={course.id}>
      <header className="chapter-header">
        <span className="kibo-bookmark" aria-hidden="true" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
          <span className="course-code-pill">
            {course.code} · {t.common.chapterShort} {String(chapter.num).padStart(2, '0')}
          </span>
          {chapter.estimatedMinutes && (
            <span className="muted mono" style={{ fontSize: '0.78rem' }}>
              {fmt(t.chapter.minRead, { n: chapter.estimatedMinutes })}
            </span>
          )}
          <span className="muted">{fmt(t.chapter.progressPct, { pct: stats.pct })}</span>
          {course.formulaSheetMarkdown && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginLeft: 'auto' }}
              onClick={onOpenFormula}
            >
              <ScrollText size={13} />
              {t.common.formulaSheetKey}
            </button>
          )}
        </div>
        <h1 className="page-title">{chapter.title}</h1>
        <p className="page-lead">{chapter.summary}</p>
      </header>

      <nav className="chapter-tabs" aria-label={t.chapter.chapterSectionsAria}>
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <a
              key={t.id}
              href={routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: t.id })}
              className={`chapter-tab ${tab === t.id ? 'active' : ''}`}
              aria-current={tab === t.id ? 'page' : undefined}
            >
              <span>{t.label}</span>
              {t.count !== undefined && <span className="tab-count">{t.count}</span>}
            </a>
          ))}
      </nav>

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

      {tab === 'exercises' && (
        <ExercisesTab
          key={`${course.id}:${chapter.id}`}
          course={course}
          chapter={chapter}
          state={state}
          onGrade={(exId, grade) => gradeExercise(course.id, chapter.id, exId, grade)}
        />
      )}

      {tab === 'sims' && (
        <div>
          {sims.length + profSims.length > 1 && (
            <div className="sim-row">
              {sims.map((s) => (
                <button key={s.id} type="button" className="btn btn-secondary btn-sm" onClick={() => document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth' })}>
                  {s.title}
                </button>
              ))}
              {profSims.length > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => document.getElementById('prof-sims')?.scrollIntoView({ behavior: 'smooth' })}>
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
    </div>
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
    <details className="chapter-documents">
      <summary>{t.chapter.originalDocuments}</summary>
      {chapter.sources.map((source, i) => {
        const link = sourceLink(source);
        return link ? <a key={i} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a> : <p key={i}>{source}</p>;
      })}
      <p className="muted">{t.chapter.localPdf}</p>
      {pdf ? (
        <>
          <a href={url} target="_blank" rel="noopener noreferrer">{pdf.name}</a>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPdf(null)}>{t.chapter.removePdf}</button>
        </>
      ) : (
        <>
          <input ref={picker} type="file" hidden accept="application/pdf" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file?.type === 'application/pdf') onPdf(file);
          }} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => picker.current?.click()}>{t.chapter.attachPdf}</button>
        </>
      )}
    </details>
  );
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
  const { t } = useI18n();
  const { state, toggleSectionRead, setReading, gradeExercise } = useStudyStore();
  const stepped = state.reading.stepped;
  const last = chapter.sections.length - 1;
  const isRead = (id: string) => !!state.readSections[sectionKey(course.id, chapter.id, id)];
  const [current, setCurrent] = useState(() => {
    const asked = chapter.sections.findIndex((s) => s.id === (section ?? bookmark));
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
    if (i >= 0) {
      setCurrent(i);
      document.getElementById(`sec-${section}`)?.scrollIntoView();
    }
  }, [chapter, section]);

  useEffect(() => {
    const id = chapter.sections[current]?.id;
    if (id) onBookmark(id);
  }, [chapter, current, onBookmark]);

  // Restore only on entry or a change of mode, never while the student scrolls.
  useEffect(() => {
    if (stepped || !top.current) return;
    const sections = Array.from(top.current.querySelectorAll<HTMLElement>('.study-section'));
    if (current > 0) sections[current]?.scrollIntoView();
    const observer = new IntersectionObserver(() => {
      const first = sections.findIndex((node) => node.getBoundingClientRect().bottom > 100);
      const visible = first < 0 ? sections.length - 1 : first;
      if (visible < 0) return;
      setCurrent(visible);
      const route = { name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'study', section: chapter.sections[visible].id } as const;
      const hash = routeToHash(route);
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    }, { rootMargin: '-100px 0px 0px' });
    sections.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, course.id, stepped]);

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

  return (
    <div className="study-grid">
      <div ref={top} className="study-main">
        {chapter.sections.length > 0 && (
          <nav className="step-bar" aria-label={t.chapter.sectionsAria}>
            <strong>{fmt(t.chapter.sectionsRead, { read: sectionsRead, total: last + 1 })}</strong>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReading({ stepped: !stepped })}>
              {stepped ? t.chapter.continuous : t.chapter.stepped}
            </button>
          </nav>
        )}

        {shown.map((sec, i) => {
          const read = isRead(sec.id);
          return (
            <section key={sec.id} id={`sec-${sec.id}`} className="study-section">
              <p className="section-position muted">{fmt(t.chapter.sectionOf, { cur: (stepped ? safeCurrent : i) + 1, total: last + 1 })}</p>
              <div className="study-section-head">
                <h2>{sec.title}</h2>
                {read && (
                  <span className="status-tag ok">
                    <Check size={12} style={{ marginRight: 4 }} />
                    {t.chapter.read}
                  </span>
                )}
              </div>

              <HighlightArea courseId={course.id} chapterId={chapter.id} sectionId={sec.id}>
                <RichContent markdown={sec.markdown} figures={sectionFigures[sec.id]} simHref={chapterHref(chapter.id, 'sims')} />

                {sec.keyPoints && sec.keyPoints.length > 0 && (
                  <details className="keypoints-box" open>
                    <summary>{t.chapter.keyTakeaways}</summary>
                    <ul>
                      {sec.keyPoints.map((kp, i) => (
                        <li key={i}><RichInline text={kp} /></li>
                      ))}
                    </ul>
                  </details>
                )}
              </HighlightArea>

              {sec.simulatorIds?.map((id) => <div key={id} className="lesson-sim">{getSimulator(id)?.render()}</div>)}
              {sec.exerciseIds?.map((id) => {
                const ex = chapter.exercises.find((e) => e.id === id);
                if (!ex) return null;
                const key = exerciseKey(course.id, chapter.id, id);
                return (
                  <details key={id} className="lesson-practice">
                    <summary>{t.chapter.tabExercises} · {ex.title}</summary>
                    <ExerciseCard ex={ex} solved={!!state.exercisesDone[key]} grade={state.exerciseGrades[key]?.grade}
                      onGrade={(grade) => gradeExercise(course.id, chapter.id, id, grade)} />
                  </details>
                );
              })}
              <QuickQuestion course={course} chapter={chapter} sectionId={sec.id} />

              <div className="section-foot">
                {stepped ? (
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={current === 0} onClick={() => goTo(current - 1)}>
                      <ChevronLeft size={14} />
                      {t.common.previous}
                    </button>
                    {read && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleSectionRead(course.id, chapter.id, sec.id)}>
                        {t.chapter.markUnread}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={read && current === last}
                      onClick={() => {
                        if (!read) toggleSectionRead(course.id, chapter.id, sec.id);
                        goTo(current + 1);
                      }}
                    >
                      {current === last ? (read ? t.chapter.chapterRead : t.chapter.finishChapter) : read ? t.chapter.nextSection : t.chapter.readNextSection}
                      {current < last && <ChevronRight size={14} />}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={`btn btn-sm ${read ? 'btn-secondary' : 'btn-ok'}`}
                    onClick={() => toggleSectionRead(course.id, chapter.id, sec.id)}
                  >
                    <Check size={14} />
                    {read ? t.chapter.markUnread : t.chapter.markRead}
                  </button>
                )}
              </div>
            </section>
          );
        })}

        {(!stepped || chapter.sections.length === 0 || current === last) && (
          <div className="chapter-pager">
            {prevChapter ? (
              <a href={chapterHref(prevChapter.id)} className="btn btn-secondary btn-sm">
                <ChevronLeft size={14} />
                {String(prevChapter.num).padStart(2, '0')}. {prevChapter.title}
              </a>
            ) : (
              <span />
            )}
            {nextChapter ? (
              <a href={chapterHref(nextChapter.id)} className="btn btn-secondary btn-sm">
                {String(nextChapter.num).padStart(2, '0')}. {nextChapter.title}
                <ChevronRight size={14} />
              </a>
            ) : (
              <a href={routeToHash({ name: 'course', courseId: course.id })} className="btn btn-secondary btn-sm">
                {t.chapter.backToSyllabus}
              </a>
            )}
          </div>
        )}
      </div>

      <aside className="study-toc" aria-label={t.chapter.onThisPage}>
        <h2 className="study-toc-title">{t.chapter.inChapter}</h2>
        {chapter.sections.map((sec, i) => (
          <a
            key={sec.id}
            href={routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'study', section: sec.id })}
            className={`${isRead(sec.id) ? 'read' : ''} ${i === current ? 'current' : ''}`}
            aria-current={i === current ? 'location' : undefined}
            onClick={(e) => {
              e.preventDefault();
              goTo(i);
            }}
          >
            <span style={{ flex: 1 }}>{i + 1}. {sec.title}</span>
            {isRead(sec.id) && <Check size={12} />}
          </a>
        ))}
        <details className="revision-sheet">
          <summary>{t.chapter.revisionSheet}</summary>
          <p>{chapter.summary}</p>
          {chapter.sections.map((sec) => sec.keyPoints?.length ? (
            <div key={sec.id}>
              <strong>{sec.title}</strong>
              <ul>{sec.keyPoints.map((point, i) => <li key={i}><RichInline text={point} /></li>)}</ul>
            </div>
          ) : null)}
        </details>
        {documents}
        <h2 className="study-toc-title">{t.course.syllabus}</h2>
        {course.chapters.map((ch) => (
          <a key={ch.id} href={chapterHref(ch.id)} aria-current={ch.id === chapter.id ? 'page' : undefined}>
            <span className="mono">{String(ch.num).padStart(2, '0')}</span> {ch.title}
          </a>
        ))}
        <details className="practice-links">
          <summary>{t.chapter.nextPractice}</summary>
          {chapter.flashcards.length > 0 && <a href={chapterHref(chapter.id, 'flashcards')}>{t.chapter.tabFlashcards}</a>}
          {chapter.quiz.length > 0 && <a href={chapterHref(chapter.id, 'quiz')}>{t.chapter.tabQuiz}</a>}
          <a href="#/review">{t.app.dailyReview}</a>
          <a href={routeToHash({ name: 'course-exam', courseId: course.id })}>{t.course.mockExam}</a>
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
  if (!questions.length) return null;
  return (
    <details className="quick-question lesson-practice">
      <summary>{t.chapter.checkUnderstanding}</summary>
      {questions.map((question) => (
        <QuizCard
          key={question.id}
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

  return (
    <div className="quiz-list">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div className="filter-pills">
          <button type="button" className={`filter-pill ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
            {fmt(t.chapter.filterAll, { n: chapter.quiz.length })}
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'missed' ? 'active' : ''}`}
            onClick={() => setFilter('missed')}
          >
            {t.chapter.filterMissed}
          </button>
          <button
            type="button"
            className={`filter-pill ${filter === 'unanswered' ? 'active' : ''}`}
            onClick={() => setFilter('unanswered')}
          >
            {t.chapter.filterUnanswered}
          </button>
        </div>
        <span className="mono muted" style={{ fontSize: '0.82rem' }}>
          {fmt(t.chapter.correctOf, { ok: correctCount, total: chapter.quiz.length })}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">{t.chapter.noQuizMatch}</div>
      ) : (
        items.map((q) => (
          <QuizCard
            key={q.id}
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
}: {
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

  const cardStatus = submitted ? (localOk ? 'is-correct' : 'is-wrong') : '';

  return (
    <article className={`quiz-card ${cardStatus}`}>
      <div className="quiz-head">
        <span className="mono">
          {fmt(t.chapter.questionNum, { n: index })} ·{' '}
          {question.type === 'mcq' ? (isMulti ? t.chapter.typeMulti : t.chapter.typeMcq) : question.type === 'tf' ? t.chapter.typeTf : t.chapter.typeShort}
        </span>
        {previous && (
          <span className={`status-tag ${previous.correct ? 'ok' : 'bad'}`}>
            {previous.correct ? t.chapter.passed : t.chapter.needsReview}
          </span>
        )}
      </div>

      <RichContent markdown={question.q} />

      {question.type === 'mcq' && (
        <>
          <div className="quiz-options">
            {question.options.map((opt, idx) => {
              const expected = Array.isArray(question.answer) ? question.answer : [question.answer];
              const isSelected = selected.includes(idx);
              let cls = 'quiz-opt';
              if (submitted) {
                if (expected.includes(idx)) cls += ' right';
                else if (isSelected) cls += ' miss';
              } else if (isSelected) {
                cls += ' selected';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  className={cls}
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
                  <span className="mono muted" style={{ minWidth: 18 }}>
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  <span style={{ flex: 1 }}><RichInline text={opt} /></span>
                </button>
              );
            })}
          </div>
          {!submitted ? (
            <button type="button" className="btn btn-sm" disabled={!selected.length} onClick={checkMcq}>
              {t.chapter.checkAnswer}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSubmitted(false);
                setSelected([]);
                setLocalOk(null);
              }}
            >
              {t.chapter.tryAgain}
            </button>
          )}
        </>
      )}

      {question.type === 'tf' && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          {[true, false].map((val) => {
            const label = val ? t.common.trueLabel : t.common.falseLabel;
            let cls = 'btn btn-secondary btn-sm';
            if (submitted && val === question.answer) cls = 'btn btn-ok btn-sm';
            else if (submitted && tfChoice === val && val !== question.answer) cls = 'btn btn-danger btn-sm';
            return (
              <button key={String(val)} type="button" className={cls} disabled={submitted} onClick={() => checkTf(val)}>
                {label}
              </button>
            );
          })}
          {submitted && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSubmitted(false);
                setTfChoice(null);
                setLocalOk(null);
              }}
            >
              {t.common.reset}
            </button>
          )}
        </div>
      )}

      {question.type === 'short' && (
        <div>
          <textarea
            className="quiz-textarea"
            placeholder={t.chapter.shortPlaceholder}
            value={shortDraft}
            onChange={(e) => setShortDraft(e.target.value)}
          />
          {!submitted ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSubmitted(true)}>
              {t.chapter.revealModel}
            </button>
          ) : (
            <div>
              <div className="disclosure-block solution" style={{ marginBottom: 10 }}>
                <div className="muted mono" style={{ fontSize: '0.72rem', marginBottom: 6 }}>
                  {t.chapter.modelAnswer}
                </div>
                <RichContent markdown={question.answer} />
              </div>
              {localOk === null && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-ok btn-sm" onClick={() => selfGrade(true)}>
                    {t.chapter.iGotIt}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => selfGrade(false)}>
                    {t.chapter.reviewAgain}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {submitted && (
        <div role="status" className={`quiz-feedback ${localOk === true ? 'ok' : localOk === false ? 'bad' : ''}`}>
          {localOk !== null && <strong>{localOk ? t.chapter.passed : t.chapter.needsReview}</strong>}
          <RichContent markdown={question.explain} />
        </div>
      )}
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
    <div className="exercise-list">
      {chapter.exercises.map((ex) => {
        const key = exerciseKey(course.id, chapter.id, ex.id);
        return (
          <ExerciseCard
            key={ex.id}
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

const GRADES: { id: ExerciseGrade; label: string; cls: string }[] = [
  { id: 'alone', label: 'Alone', cls: 'btn-ok' },
  { id: 'help', label: 'With help', cls: '' },
  { id: 'failed', label: 'Failed', cls: 'btn-danger' },
];

function ExerciseCard({
  ex,
  solved,
  grade,
  onGrade,
}: {
  ex: Chapter['exercises'][number];
  solved: boolean;
  grade?: ExerciseGrade;
  onGrade: (grade: ExerciseGrade | null) => void;
}) {
  const { t } = useI18n();
  const [hintsShown, setHintsShown] = useState(0);
  const [showSolution, setShowSolution] = useState(false);

  const diffClass = ex.difficulty === 'hard' ? 'bad' : ex.difficulty === 'medium' ? 'warn' : 'ok';
  const diffLabel = ex.difficulty === 'hard' ? t.chapter.diffHard : ex.difficulty === 'medium' ? t.chapter.diffMedium : t.chapter.diffEasy;
  const gradeLabels: Record<ExerciseGrade, string> = {
    alone: t.chapter.gradeAlone,
    help: t.chapter.gradeHelp,
    failed: t.chapter.gradeFailed,
  };

  return (
    <article className={`exercise-card ${solved ? 'solved' : ''}`}>
      <div className="exercise-head">
        <div>
          <h3 className="exercise-title">{ex.title}</h3>
          <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className={`status-tag ${diffClass}`}>
              {diffLabel}
            </span>
            <span className="muted mono" style={{ fontSize: '0.74rem' }}>
              {ex.source}
            </span>
          </div>
        </div>
        {solved && !grade && (
          <span className="status-tag ok">
            <Check size={11} style={{ marginRight: 3 }} />
            {t.chapter.solved}
          </span>
        )}
      </div>

      <RichContent markdown={ex.statement} />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        {hintsShown < ex.hints.length && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHintsShown((h) => h + 1)}>
            <Lightbulb size={14} />
            {fmt(t.chapter.revealHint, { cur: hintsShown + 1, total: ex.hints.length })}
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowSolution((s) => !s)}>
          <ChevronDown size={14} />
          {showSolution ? t.chapter.hideSolution : t.chapter.showSolution}
        </button>
      </div>

      {hintsShown > 0 && (
        <div className="disclosure-block">
          {ex.hints.slice(0, hintsShown).map((hint, i) => (
            <div key={i} style={{ marginTop: i > 0 ? 8 : 0, fontSize: '0.9rem' }}>
              <strong className="mono" style={{ fontSize: '0.76rem' }}>
                {fmt(t.chapter.hintNum, { n: i + 1 })}
              </strong>{' '}
              <RichInline text={hint} />
            </div>
          ))}
        </div>
      )}

      {showSolution && (
        <div className="disclosure-block solution">
          <div className="muted mono" style={{ fontSize: '0.72rem', marginBottom: 8 }}>
            {t.chapter.workedSolution}
          </div>
          <RichContent markdown={ex.solution} />
        </div>
      )}

      <div className="ex-grade" role="group" aria-label={t.chapter.howDidItGo}>
        <span className="muted">{t.chapter.howDidItGo}</span>
        {GRADES.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`btn btn-sm ${grade === g.id ? g.cls : 'btn-secondary'}`}
            aria-pressed={grade === g.id}
            onClick={() => onGrade(grade === g.id ? null : g.id)}
          >
            {gradeLabels[g.id]}
          </button>
        ))}
      </div>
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
    <div>
      <input
        type="search"
        className="glossary-search"
        placeholder={t.chapter.glossaryPlaceholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {filtered.length === 0 ? (
        <div className="empty-state">{fmt(t.chapter.noGlossaryMatch, { query })}</div>
      ) : (
        <table className="glossary-table">
          <thead>
            <tr>
              <th style={{ width: '28%' }}>{t.chapter.glossaryTerm}</th>
              <th>{t.chapter.glossaryDef}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.term}</strong>
                  {item.badge && (
                    <span className="status-tag" style={{ marginLeft: 8 }}>
                      {item.badge}
                    </span>
                  )}
                </td>
                <td>
                  <RichContent markdown={item.def} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
