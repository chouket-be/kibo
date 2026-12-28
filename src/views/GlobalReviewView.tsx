import { useMemo } from 'react';
import { DeckCard, FlashcardDeck } from '../components/FlashcardDeck';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { cardKey, exerciseKey, quizKey, useStudyStore } from '../store/useStudyStore';
import { isOpenError } from '../utils/mastery';
import { routeToHash } from '../utils/router';
import { questionsBySection } from '../utils/sectionQuestions';
import { CourseMeta } from '../types/course';
import { GlossaryTab } from './ChapterView';
import { collectErrors } from './ErrorsView';

export function GlobalReviewView() {
  const { t } = useI18n();
  const { courses, allChapters } = useCourseCatalog();
  const { state } = useStudyStore();
  const errors = collectErrors(state, Date.now(), undefined, allChapters);
  const toRedo = errors.questions.length + errors.exercises.length;
  const weakSections = useMemo(() => allChapters.flatMap((ch) => {
    const failed = ch.quiz.filter((q) => isOpenError(state.quizResults[quizKey(ch.courseId, ch.id, q.id)]));
    const questions = failed.length ? questionsBySection(ch) : null;
    return ch.sections.filter((section) =>
      questions?.[section.id].some((q) => failed.includes(q)) ||
      section.exerciseIds?.some((id) => {
        const grade = state.exerciseGrades[exerciseKey(ch.courseId, ch.id, id)]?.grade;
        return grade === 'help' || grade === 'failed';
      })
    ).map((section) => ({ ch, section }));
  }), [allChapters, state.quizResults, state.exerciseGrades]);
  const cards = useMemo<DeckCard[]>(() => {
    const out: DeckCard[] = [];
    for (const ch of allChapters) {
      const code = courses.find((c) => c.id === ch.courseId)?.code ?? ch.courseId.toUpperCase();
      for (const f of ch.flashcards) {
        out.push({
          key: cardKey(ch.courseId, ch.id, f.id),
          q: f.q,
          a: f.a,
          tag: f.tag,
          contextLabel: `${code} · ${t.common.chapterShort} ${ch.num}`,
        });
      }
    }
    return out;
  }, [allChapters, courses, t.common.chapterShort]);

  return (
    <div>
      <header style={{ marginBottom: 24 }}>
        <h1 className="page-title">{t.review.globalTitle}</h1>
        {weakSections.length > 0 && (
          <section>
            <h2 className="section-heading">{t.chapter.revisit}</h2>
            <div className="rd-list">
              {weakSections.map(({ ch, section }) => (
                <a className="err-ex" key={`${ch.courseId}:${ch.id}:${section.id}`}
                  href={routeToHash({ name: 'chapter', courseId: ch.courseId, chapterId: ch.id, tab: 'study', section: section.id })}>
                  <span>{ch.title} · <strong>{section.title}</strong></span>
                </a>
              ))}
            </div>
          </section>
        )}
        <p className="page-lead">
          {t.review.globalLeadPrefix} <kbd className="mono">Space</kbd> {t.review.globalLeadMid}{' '}
          <kbd className="mono">1</kbd>–<kbd className="mono">4</kbd> {t.review.globalLeadSuffix}
        </p>
        <a href="#/errors" className="btn btn-secondary btn-sm" style={{ marginTop: 12 }}>
          {toRedo ? fmt(t.review.errorNotebookLink, { n: toRedo }) : t.app.errorNotebook}
        </a>
      </header>
      <FlashcardDeck cards={cards} defaultFilter="due" emptyMessage={t.review.globalEmpty} />
    </div>
  );
}

export function CourseFlashcardsView({ course }: { course: CourseMeta }) {
  const { t } = useI18n();
  const cards = useMemo<DeckCard[]>(() => {
    const out: DeckCard[] = [];
    for (const ch of course.chapters) {
      for (const f of ch.flashcards) {
        out.push({
          key: cardKey(course.id, ch.id, f.id),
          q: f.q,
          a: f.a,
          tag: f.tag,
          contextLabel: `${t.common.chapterShort} ${String(ch.num).padStart(2, '0')}`,
        });
      }
    }
    return out;
  }, [course, t.common.chapterShort]);

  return (
    <div data-course={course.id}>
      <header style={{ marginBottom: 24 }}>
        <span className="course-code-pill">{course.code}</span>
        <h1 className="page-title" style={{ marginTop: 8 }}>
          {t.review.courseFlashcardsTitle}
        </h1>
        <p className="page-lead">{fmt(t.review.courseFlashcardsLead, { code: course.code })}</p>
      </header>
      <FlashcardDeck cards={cards} defaultFilter="all" emptyMessage={fmt(t.review.courseFlashcardsEmpty, { code: course.code })} />
    </div>
  );
}

export function CourseGlossaryView({ course }: { course: CourseMeta }) {
  const { t } = useI18n();
  const items = useMemo(
    () =>
      course.chapters.flatMap((ch) =>
        ch.glossary.map((g) => ({
          id: `${ch.id}-${g.id}`,
          term: g.term,
          def: g.def,
          badge: `${t.common.chapterShort} ${String(ch.num).padStart(2, '0')}`,
        }))
      ),
    [course, t.common.chapterShort]
  );

  return (
    <div data-course={course.id}>
      <header style={{ marginBottom: 24 }}>
        <span className="course-code-pill">{course.code}</span>
        <h1 className="page-title" style={{ marginTop: 8 }}>
          {t.review.courseGlossaryTitle}
        </h1>
        <p className="page-lead">{fmt(t.review.courseGlossaryLead, { code: course.code })}</p>
      </header>
      {items.length ? (
        <GlossaryTab items={items} />
      ) : (
        <div className="empty-state">{fmt(t.review.courseGlossaryEmpty, { code: course.code })}</div>
      )}
    </div>
  );
}
