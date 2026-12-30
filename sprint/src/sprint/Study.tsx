import { Busy } from '../components/Busy';
import { useEffect, useRef, useState } from 'react';
import { HighlightArea } from '../components/Highlights';
import { ReadingMenu } from '../components/ReadingMenu';
import { RichContent, RichInline } from '../components/RichContent';
import { COURSES, getChapter, getCourse } from '../data';
import { sectionKey, useStudyStore } from '../store/useStudyStore';
import type { Chapter, CourseId } from '../types/course';
import type { StudyPlan } from '../utils/planner';
import { post, type Ref } from './api';
import { useVoice } from './Inputs';
import { Listen } from './Listen';

export type View = 'summary' | 'theory';

/** The chapters on the left, one of them on the right: summary or full theory. */
export function Study({ plan, target, view, section, onPick, onView, onBack }: {
  plan: StudyPlan;
  target: Ref;
  view: View;
  section?: string;
  onPick: (r: Ref) => void;
  onView: (v: View, section?: string) => void;
  onBack?: () => void;
}) {
  const { state } = useStudyStore();
  const voice = useVoice();
  const course = getCourse(target.courseId);
  const chapter = getChapter(target.courseId, target.chapterId)!;

  return (
    <div className="study">
      <nav className="chapters" aria-label="Chapitres">
        {COURSES.map((c) => (
          <details key={c.id} open={c.id === course.id}>
            <summary>{c.code}</summary>
            {c.chapters.map((ch) => {
              const read = ch.sections.filter((s) => state.readSections[sectionKey(c.id, ch.id, s.id)]).length;
              const level = plan.chapters.find((k) => k.key === `${c.id}:${ch.id}`)?.mastery.level ?? 0;
              const seen = level >= 60 || (read > 0 && read === ch.sections.length);
              return (
                <button
                  key={ch.id}
                  type="button"
                  className={c.id === course.id && ch.id === chapter.id ? 'on' : ''}
                  onClick={() => onPick({ courseId: c.id as CourseId, chapterId: ch.id })}
                >
                  <span>{seen ? '✓ ' : ''}{ch.num}. {ch.title}</span>
                </button>
              );
            })}
          </details>
        ))}
      </nav>

      <div className="reading" data-course={course.id}>
        <div className="row">
          {(['summary', 'theory'] as const).map((v) => (
            <button key={v} type="button" className={`btn btn-sm ${view === v ? '' : 'btn-secondary'}`} onClick={() => onView(v)}>
              {v === 'summary' ? 'Résumé' : 'Théorie complète'}
            </button>
          ))}
          <span className="grow" />
          <ReadingMenu />
          {onBack && <button type="button" className="btn btn-sm" onClick={onBack}>Retour à l’exercice</button>}
        </div>
        <h1><RichInline text={chapter.title} /></h1>
        {view === 'summary' ? (
          <>
            {voice && <Listen key={`${course.id}:${chapter.id}`} target={target} />}
            <Summary target={target} />
          </>
        ) : (
          <Theory key={`${course.id}:${chapter.id}`} courseId={course.id} chapter={chapter} section={section} />
        )}
      </div>
    </div>
  );
}

function Theory({ courseId, chapter, section }: { courseId: CourseId; chapter: Chapter; section?: string }) {
  const { state, toggleSectionRead } = useStudyStore();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (section) root.current?.querySelector(`[data-section="${section}"]`)?.scrollIntoView({ behavior: 'smooth' });
  }, [section]);
  return (
    <div ref={root}>
      <p className="muted">Sources : {chapter.sources.join(', ')}</p>
      {chapter.sections.map((s) => {
        const read = !!state.readSections[sectionKey(courseId, chapter.id, s.id)];
        return (
          <section key={s.id} data-section={s.id}>
            <h2><RichInline text={s.title} /></h2>
            <HighlightArea courseId={courseId} chapterId={chapter.id} sectionId={s.id}>
              <RichContent markdown={s.markdown} />
            </HighlightArea>
            <button type="button" className={`btn btn-sm ${read ? '' : 'btn-secondary'}`} onClick={() => toggleSectionRead(courseId, chapter.id, s.id)}>
              {read ? '✓ Lu' : 'Marquer comme lu'}
            </button>
          </section>
        );
      })}
    </div>
  );
}

export function Summary({ target }: { target: Ref }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const chapter = getChapter(target.courseId, target.chapterId)!;
  useEffect(() => {
    let live = true;
    setText('');
    setError('');
    post<{ markdown: string }>('/api/summary', { ref: target })
      .then((r) => live && setText(r.markdown))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [target.courseId, target.chapterId]);

  if (error) return <p className="error">{error}</p>;
  if (!text)
    return (
      <>
        <Busy label="Écriture du résumé, la première fois seulement. Il apparaîtra ici tout seul." usual="1 à 2 minutes" />
        <h3>Dans ce chapitre</h3>
        <RichContent markdown={chapter.summary} />
      </>
    );
  return (
    <article className="synthesis">
      <RichContent markdown={text} />
    </article>
  );
}
