import { useMemo } from 'react';
import { DeckCard, FlashcardDeck } from '../components/FlashcardDeck';
import { PageHeader } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { useActiveCourses } from '../store/useActiveCourses';
import { cardKey } from '../store/useStudyStore';
import { CourseMeta } from '../types/course';
import { GlossaryTab } from './ChapterView';
import { ReviewFirst } from './ReviewFirst';
import { ReviewTabs } from './ReviewTabs';

export function GlobalReviewView() {
  const { t } = useI18n();
  const { active: courses, past, chapters: allChapters } = useActiveCourses();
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

  return (
    <>
      <PageHeader title={t.nav.review} tabs={<ReviewTabs current="review" />} />

      <ReviewFirst />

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
        <div className="tiwi-empty">{fmt(t.review.courseGlossaryEmpty, { code: course.code })}</div>
      )}
    </>
  );
}
