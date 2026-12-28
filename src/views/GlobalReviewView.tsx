import { useMemo } from 'react';
import { DeckCard, FlashcardDeck } from '../components/FlashcardDeck';
import { PageHeader } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { useActiveCourses } from '../store/useActiveCourses';
import { cardKey, exerciseKey, quizKey, useStudyStore } from '../store/useStudyStore';
import { isOpenError } from '../utils/mastery';
import { routeToHash } from '../utils/router';
import { questionsBySection } from '../utils/sectionQuestions';
import { CourseMeta } from '../types/course';
import { GlossaryTab } from './ChapterView';
import { collectErrors } from './ErrorsView';

export function GlobalReviewView() {
  const { t } = useI18n();
  const { active: courses, past, chapters: allChapters } = useActiveCourses();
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

  // Say why there is nothing when the only cards belong to past exams.
  const onlyPastCards = past.some((c) => c.chapters.some((ch) => ch.flashcards.length));

  const weakCourses = courses
    .map((course) => ({ course, items: weakSections.filter((x) => x.ch.courseId === course.id) }))
    .filter((g) => g.items.length);

  return (
    <>
      <PageHeader
        title={t.review.globalTitle}
        actions={
          <a href="#/errors" className="kb-btn kb-btn-second">
            {toRedo ? fmt(t.review.errorNotebookLink, { n: toRedo }) : t.app.errorNotebook}
          </a>
        }
      />

      {weakCourses.length > 0 && (
        <section className="kb-stack kb-measure">
          <h2 className="kb-heading">{t.chapter.revisit}</h2>
          {weakCourses.map(({ course, items }) => (
            <div className="kibo-review-group" key={course.id} data-course={course.id}>
              <h3 className="kb-row kb-group-title">
                <span className="kb-dot" style={{ background: course.colorVar }} />
                {course.code}
              </h3>
              {items.map(({ ch, section }) => (
                <a className="kb-link kb-tap" key={`${ch.id}:${section.id}`}
                  href={routeToHash({ name: 'chapter', courseId: ch.courseId, chapterId: ch.id, tab: 'study', section: section.id })}>
                  {ch.title} · {section.title}
                </a>
              ))}
            </div>
          ))}
        </section>
      )}

      <FlashcardDeck cards={cards} defaultFilter="due" emptyMessage={onlyPastCards ? t.review.globalPast : t.review.globalEmpty} />
    </>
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
    <>
      <PageHeader title={t.review.courseFlashcardsTitle} />
      <FlashcardDeck cards={cards} defaultFilter="all" emptyMessage={fmt(t.review.courseFlashcardsEmpty, { code: course.code })} />
    </>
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
    <>
      <PageHeader title={t.review.courseGlossaryTitle} />
      {items.length ? (
        <GlossaryTab items={items} />
      ) : (
        <div className="kibo-empty">{fmt(t.review.courseGlossaryEmpty, { code: course.code })}</div>
      )}
    </>
  );
}
