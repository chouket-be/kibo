import { useMemo } from 'react';
import { DeckCard, FlashcardDeck } from '../components/FlashcardDeck';
import { useCourseCatalog } from '../store/courseStore';
import { cardKey, useStudyStore } from '../store/useStudyStore';
import { CourseMeta } from '../types/course';
import { GlossaryTab } from './ChapterView';
import { collectErrors } from './ErrorsView';

export function GlobalReviewView() {
  const { courses, allChapters } = useCourseCatalog();
  const { state } = useStudyStore();
  const errors = collectErrors(state, Date.now(), undefined, allChapters);
  const toRedo = errors.questions.length + errors.exercises.length;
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
          contextLabel: `${code} · Ch ${ch.num}`,
        });
      }
    }
    return out;
  }, [allChapters, courses]);

  return (
    <div>
      <header style={{ marginBottom: 24 }}>
        <h1 className="page-title">Daily Spaced-Repetition Review</h1>
        <p className="page-lead">
          Cross-course SM-2 flashcard queue. Use <kbd className="mono">Space</kbd> to reveal and keys{' '}
          <kbd className="mono">1</kbd>–<kbd className="mono">4</kbd> to rate recall.
        </p>
        {toRedo > 0 && (
          <a href="#/errors" className="btn btn-secondary btn-sm" style={{ marginTop: 12 }}>
            Error notebook: {toRedo} to redo
          </a>
        )}
      </header>
      <FlashcardDeck cards={cards} defaultFilter="due" emptyMessage="No flashcards authored yet." />
    </div>
  );
}

export function CourseFlashcardsView({ course }: { course: CourseMeta }) {
  const cards = useMemo<DeckCard[]>(() => {
    const out: DeckCard[] = [];
    for (const ch of course.chapters) {
      for (const f of ch.flashcards) {
        out.push({
          key: cardKey(course.id, ch.id, f.id),
          q: f.q,
          a: f.a,
          tag: f.tag,
          contextLabel: `Ch ${String(ch.num).padStart(2, '0')}`,
        });
      }
    }
    return out;
  }, [course]);

  return (
    <div data-course={course.id}>
      <header style={{ marginBottom: 24 }}>
        <span className="course-code-pill">{course.code}</span>
        <h1 className="page-title" style={{ marginTop: 8 }}>
          Course Flashcards
        </h1>
        <p className="page-lead">All SM-2 cards across authored {course.code} chapters.</p>
      </header>
      <FlashcardDeck cards={cards} defaultFilter="all" emptyMessage={`No flashcards authored for ${course.code} yet.`} />
    </div>
  );
}

export function CourseGlossaryView({ course }: { course: CourseMeta }) {
  const items = useMemo(
    () =>
      course.chapters.flatMap((ch) =>
        ch.glossary.map((g) => ({
          id: `${ch.id}-${g.id}`,
          term: g.term,
          def: g.def,
          badge: `Ch ${String(ch.num).padStart(2, '0')}`,
        }))
      ),
    [course]
  );

  return (
    <div data-course={course.id}>
      <header style={{ marginBottom: 24 }}>
        <span className="course-code-pill">{course.code}</span>
        <h1 className="page-title" style={{ marginTop: 8 }}>
          Course Glossary
        </h1>
        <p className="page-lead">Searchable terminology index across {course.code}.</p>
      </header>
      {items.length ? (
        <GlossaryTab items={items} />
      ) : (
        <div className="empty-state">No glossary entries authored for {course.code} yet.</div>
      )}
    </div>
  );
}
