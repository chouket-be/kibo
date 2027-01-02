import { useEffect, useMemo, useState } from 'react';
import { setOnScreen } from '../assistant/screen';
import { FlashcardDeck } from '../components/FlashcardDeck';
import { ActivityGlyph, Glyph, type GlyphName, StatusIcon } from '../components/Tiwi';
import { TiwiMark } from '../components/TiwiMark';
import { RichInline } from '../components/RichContent';
import { SectionBody } from '../components/SectionBody';
import { ForYou } from '../engine/ForYou';
import { ItemActions } from '../components/ItemActions';
import { Assisted } from '../exercises/Assisted';
import { figuresFor } from '../figures';
import { fmt, useI18n } from '../i18n';
import { setSession, useSession, type Session } from '../session/current';
import { sessionProgress, type SessionProgress } from '../session/progress';
import { planSession, stepAfter, stepShown, stillThere, workedItems, type SessionStep, type StepId } from '../session/steps';
import { useCourseCatalog } from '../store/courseStore';
import { usePlan } from '../store/usePlan';
import { cardKey, exerciseKey, quizKey, useStudyStore, WarmupActivity } from '../store/useStudyStore';
import type { Chapter, CourseMeta } from '../types/course';
import type { StudyPurpose } from '../types/schedule';
import { sessionMinutes } from '../utils/effort';
import { routeToHash, type Route } from '../utils/router';
import { getTodayDateStr, lessonKey } from '../utils/scheduleEngine';
import { ExerciseCard, QuizCard } from './ChapterView';

type Work = Extract<Route, { name: 'work' }>;

/** One study session on one chapter: its programme, then one thing at a time, then what was done. */
export function WorkSessionView({ course, chapter, route }: { course: CourseMeta; chapter: Chapter; route: Work }) {
  const { t } = useI18n();
  const { engine, isEngineCourse } = useCourseCatalog();
  const { state, setSessionsDone } = useStudyStore();
  const plan = usePlan();
  const stored = useSession();
  // Typed into a course of the engine: the engine holds no text of it
  const typedInEngine = isEngineCourse(course.id) && !!chapter.handWritten;
  const assistant = engine.connected && isEngineCourse(course.id) && !typedInEngine;
  const date = route.date ?? getTodayDateStr();
  const saved = stored && stored.courseId === course.id && stored.chapterId === chapter.id && stored.purpose === route.purpose
    && (stored.date ?? getTodayDateStr(new Date(stored.startedAt))) === date ? stored : null;
  const session = saved && { ...saved, steps: stillThere(saved.steps, chapter, assistant) };
  const progress = session && sessionProgress(session, chapter, state);

  // Before the start, what the session would hold today
  const steps = session?.steps ?? planSession(chapter, route.purpose, state, Date.now(), assistant);
  const hrefOf = (step?: StepId | 'done') => routeToHash({ ...route, date, step });
  const go = (step?: StepId | 'done') => (window.location.hash = hrefOf(step));
  const step = saved && route.step && route.step !== 'done' ? stepShown(saved.steps, steps, route.step) : undefined;
  const finished = session && (route.step === 'done' || (route.step && !step));
  const complete = !!finished && progress?.status === 'complete';
  const next = step && stepAfter(steps, step.id);
  const slotKey = lessonKey(chapter.courseId, chapter.id);
  const warmup = route.purpose === 'exam-warmup';
  const slot = finished && !warmup ? state.dayPlans[date]?.slots.find((planned) => planned.key === slotKey) : undefined;
  const shouldMark = complete && !!slot && slot.done === undefined && date <= getTodayDateStr();
  useEffect(() => {
    // Done ahead of its day, a session stays planned.
    if (shouldMark) setSessionsDone(date, { [slotKey]: true }, true);
  }, [shouldMark, date, slotKey, setSessionsDone]);

  const planned = plan.chapters.find((c) => c.courseId === course.id && c.chapter.id === chapter.id)?.chapter ?? chapter;
  const block = plan.days.find((d) => d.date === date)?.blocks.find((b) => b.courseId === course.id && b.chapterId === chapter.id);
  const purposes: Record<StudyPurpose, string> = {
    learn: t.schedule.purposeLearn,
    practice: t.schedule.purposePractice,
    reinforce: t.schedule.purposeReinforce,
    review: t.schedule.purposeReview,
    'oral-prep': t.schedule.purposeOral,
    'exam-warmup': t.schedule.purposeWarmup,
  };
  const chapterHref = routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'study' });

  const start = () => {
    if (!saved) setSession({ courseId: course.id, chapterId: chapter.id, purpose: route.purpose, date, startedAt: Date.now(), steps, read: [] });
    go((progress ? progress.next : steps[0])?.id ?? 'done');
  };

  const body = step && saved && <StepBody key={step.id} course={course} chapter={chapter} step={step} session={saved} assisted={assistant} />;

  const stepGlyph: Record<StepId, GlyphName> = {
    summary: 'sheet',
    exercises: 'exercises',
    quiz: 'quiz',
    cards: 'flashcards',
    recall: 'assistant',
    oral: 'assistant',
  };

  return (
    <div className="tiwi-work">
      <div className="kb-row kb-split">
        <div className="kb-row">
          <a href="#/" className="tiwi-brand-mini" aria-label="Tiwi">
            <TiwiMark height={20} label="" />
          </a>
          <a className="kb-link kb-tap" href={routeToHash({ name: 'schedule', date: route.date })}>
            <Glyph name="back" />
            <span>{t.common.schedule}</span>
          </a>
        </div>
        {!finished && (
          <div className="kb-row">
            {engine.present && !typedInEngine && (engine.connected || isEngineCourse(course.id)) && <ForYou key={`${course.id}:${chapter.id}`} courseId={course.id} chapterId={chapter.id} title={chapter.title} kicker={course.code} className="kb-link kb-tap" />}
            {session && (
              <a className="kb-link kb-tap" href={routeToHash({ name: 'schedule', date: route.date })} onClick={() => setSession(null)}>
                <Glyph name="close" />
                <span>{t.session.quit}</span>
              </a>
            )}
          </div>
        )}
      </div>

      <header className="kb-stack kb-tight">
        <h1 className={step ? 'kb-heading' : 'tiwi-page-title'}>
          {chapter.title} <span className="kb-caption">{course.code}</span>
        </h1>
        {!step && !finished && (
          <p className="tiwi-page-lead">
            {purposes[route.purpose]}
            {block && <><br />{t.session.slot} {block.start}–{block.end}</>}
            <br />{t.session.effort} {fmt(t.profile.minutes, { n: sessionMinutes(planned, steps) })}
          </p>
        )}
        {!step && !finished && block?.adaptiveReason && <p className="kb-caption">{block.adaptiveReason}</p>}
      </header>

      {step && progress && (
        <nav className="tiwi-tabs" aria-label={t.session.steps}>
          {progress.lines.map(({ step: s, done }) => (
            <a key={s.id} className="tiwi-tab" href={hrefOf(s.id)} aria-current={s.id === step.id ? 'page' : undefined}>
              {done ? <StatusIcon name="corrected" /> : <Glyph name={stepGlyph[s.id]} />}
              <span>{t.session[s.id]}</span>
            </a>
          ))}
        </nav>
      )}

      {!step && !finished && (
        <>
          <ol className="tiwi-course-list tiwi-work-plan">
            {steps.map((s, i) => (
              <li key={s.id}>
                <span className="tiwi-entry-num">{i + 1}</span>
                <StepSummary step={s} chapter={chapter} />
              </li>
            ))}
          </ol>
          <div className="kb-row">
            <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={start}>
              {session ? <Glyph name="resume" /> : <ActivityGlyph name="play" />}
              <span>{session ? t.work.resume : t.work.start}</span>
            </button>
            <a className="kb-link kb-tap" href={chapterHref}>{t.work.whole}</a>
          </div>
        </>
      )}

      {step && saved && (
        <>
          {warmup ? <WarmupActivity>{body}</WarmupActivity> : body}
          <div>
            <button
              type="button"
              className="tiwi-btn tiwi-btn-primary"
              onClick={() => {
                if ((step.id === 'recall' || step.id === 'oral') && saved.talks?.[step.id] === 'opened') {
                  setSession({ ...saved, talks: { ...saved.talks, [step.id]: 'done' } });
                }
                go(next?.id ?? 'done');
                window.scrollTo({ top: 0 });
              }}
            >
              <span>{next ? fmt(t.session.next, { step: t.session[next.id].toLowerCase() }) : t.session.finish}</span>
              <Glyph name="next" />
            </button>
          </div>
        </>
      )}

      {finished && progress && <Summary chapter={chapter} progress={progress} marked={slot?.done === true} route={route} chapterHref={chapterHref} />}
    </div>
  );
}

/** What one step of the programme holds. */
function StepSummary({ step, chapter }: { step: SessionStep; chapter: Chapter }) {
  const { t } = useI18n();
  const count = { summary: t.work.sections, exercises: t.work.exercises, quiz: t.work.questions, cards: t.work.cards, recall: t.work.talk, oral: t.work.talk }[step.id];
  const names =
    step.id === 'summary' ? step.items.map((id) => chapter.sections.find((s) => s.id === id)?.title)
    : step.id === 'exercises' ? step.items.map((id) => chapter.exercises.find((x) => x.id === id)?.title)
    : [];
  return (
    <span className="kb-stack kb-tight">
      <strong>{t.session[step.id]}</strong>
      <span className="kb-caption">{step.items.length ? fmt(count, { n: step.items.length }) : t.work.talk}</span>
      {names.length > 0 && (
        <ul>
          {names.map((name, i) => (
            <li key={i}><RichInline text={name ?? ''} /></li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** Previous and next inside a step. */
function Pager({ index, total, onMove }: { index: number; total: number; onMove: (i: number) => void }) {
  const { t } = useI18n();
  if (total < 2) return null;
  return (
    <div className="kb-row kb-split">
      <button type="button" className="kb-link kb-touch" disabled={index === 0} onClick={() => onMove(index - 1)}>
        <Glyph name="prev" />
        <span>{t.common.previous}</span>
      </button>
      <span className="kb-caption">{fmt(t.work.position, { i: index + 1, n: total })}</span>
      <button type="button" className="kb-link kb-touch" disabled={index === total - 1} onClick={() => onMove(index + 1)}>
        <span>{t.common.next}</span>
        <Glyph name="next" />
      </button>
    </div>
  );
}

function StepBody({ course, chapter, step, session, assisted }: { course: CourseMeta; chapter: Chapter; step: SessionStep; session: Session; assisted: boolean }) {
  const { t } = useI18n();
  const { state, recordQuizAnswer, gradeExercise, toggleSectionRead } = useStudyStore();
  // Opens on the first item not yet worked on
  const [wanted, setIndex] = useState(() => {
    const worked = workedItems(step, chapter, state, session.startedAt, session.read);
    return Math.max(0, step.items.findIndex((id) => !worked.includes(id)));
  });
  // Setting the last item aside leaves the position past the end
  const index = Math.max(0, Math.min(wanted, step.items.length - 1));
  const id = step.items[index];
  const pager = <Pager index={index} total={step.items.length} onMove={setIndex} />;

  if (step.id === 'summary') {
    const section = chapter.sections.find((s) => s.id === id);
    if (!section) return null;
    const read = session.read.includes(section.id);
    return (
      <>
        {pager}
        <section className="kb-section">
          <h2 className="kb-heading">{section.title}</h2>
          <SectionBody chapter={chapter} section={section} figures={figuresFor(course.id, chapter.id, section.id)} simHref={routeToHash({ name: 'chapter', courseId: course.id, chapterId: chapter.id, tab: 'sims' })} />
          <div>
            <button
              type="button"
              className="tiwi-btn"
              disabled={read}
              onClick={() => {
                if (!state.readSections[`${course.id}:${chapter.id}:${section.id}`]) toggleSectionRead(course.id, chapter.id, section.id);
                setSession({ ...session, read: [...session.read, section.id] });
                if (index < step.items.length - 1) setIndex(index + 1);
              }}
            >
              <Glyph name="read" />
              <span>{read ? t.chapter.read : index < step.items.length - 1 ? t.chapter.readNextSection : t.chapter.markRead}</span>
            </button>
          </div>
        </section>
      </>
    );
  }

  if (step.id === 'exercises') {
    const exercise = chapter.exercises.find((x) => x.id === id);
    const key = exercise && exerciseKey(course.id, chapter.id, exercise.id);
    return (
      <>
        {pager}
        {exercise && (
          <ExerciseCard
            key={exercise.id}
            answering
            at={{ courseId: course.id, chapterId: chapter.id }}
            ex={exercise}
            solved={!!state.exercisesDone[key!]}
            grade={state.exerciseGrades[key!]?.grade}
            onGrade={(grade) => gradeExercise(course.id, chapter.id, exercise.id, grade)}
          />
        )}
        {assisted && index >= step.items.length - 1 && <Assisted course={course} chapter={chapter} />}
      </>
    );
  }

  if (step.id === 'quiz') {
    const question = chapter.quiz.find((q) => q.id === id);
    if (!question) return null;
    return (
      <>
        {pager}
        <QuizCard
          key={question.id}
          question={question}
          index={index + 1}
          report={<ItemActions courseId={course.id} chapterId={chapter.id} id={question.id} kind="quiz" />}
          onGrade={(ok) => recordQuizAnswer(course.id, chapter.id, question.id, ok)}
        />
      </>
    );
  }

  if (step.id === 'cards') return <Cards course={course} chapter={chapter} ids={step.items} />;

  const talk = step.id;
  return (
    <div>
      <button type="button" className="tiwi-btn" onClick={() => {
        if (!session.talks?.[talk]) setSession({ ...session, talks: { ...session.talks, [talk]: 'opened' } });
        setOnScreen({ talk });
      }}>
        <Glyph name="assistant" />
        <span>{talk === 'oral' ? t.work.oral : t.work.recall}</span>
      </button>
    </div>
  );
}

function Cards({ course, chapter, ids }: { course: CourseMeta; chapter: Chapter; ids: string[] }) {
  const cards = useMemo(
    () => ids.flatMap((id) => chapter.flashcards.filter((c) => c.id === id)).map((c) => ({ key: cardKey(course.id, chapter.id, c.id), q: c.q, a: c.a, tag: c.tag })),
    [course.id, chapter, ids]
  );
  return <FlashcardDeck cards={cards} defaultFilter="all" />;
}

function Summary({ chapter, progress, marked, route, chapterHref }: { chapter: Chapter; progress: SessionProgress; marked: boolean; route: Work; chapterHref: string }) {
  const { t } = useI18n();
  const { state } = useStudyStore();
  const title = { started: t.work.started, partial: t.work.partial, complete: t.work.done }[progress.status];
  const text = { summary: t.work.doneSummary, exercises: t.work.doneExercises, quiz: t.work.doneQuiz, cards: t.work.doneCards, recall: '', oral: '' };
  const complete = progress.status === 'complete';

  return (
    <>
      <h2 className="kb-heading">{title}</h2>
      <ul className="tiwi-course-list tiwi-work-plan">
        {progress.lines.map(({ step, worked, done }) => (
          <li key={step.id}>
            <span className="tiwi-entry-num">
              <StatusIcon name={done ? 'corrected' : 'todo'} />
            </span>
            <span>{step.items.length && text[step.id] ? fmt(text[step.id], {
              n: step.id === 'quiz' ? worked.filter((id) => state.quizResults[quizKey(chapter.courseId, chapter.id, id)]?.correct).length : worked.length,
              total: step.items.length,
            }) : t.session[step.id]}</span>
          </li>
        ))}
      </ul>
      {progress.status === 'started' && <p className="kb-caption">{t.work.nothing}</p>}
      {progress.status === 'partial' && <p className="kb-caption">{t.work.remaining}</p>}
      {complete && marked && <p className="kb-caption">{t.work.marked}</p>}
      <div className="kb-row">
        {progress.next && (
          <a className="tiwi-btn tiwi-btn-primary" href={routeToHash({ ...route, step: progress.next.id })}>
            <Glyph name="resume" />
            <span>{t.work.resume}</span>
          </a>
        )}
        <a className={progress.next ? 'tiwi-btn' : 'tiwi-btn tiwi-btn-primary'} href={routeToHash({ name: 'schedule', date: route.date })} onClick={complete ? () => setSession(null) : undefined}>
          <Glyph name="back" />
          <span>{t.work.back}</span>
        </a>
        <a className="kb-link kb-tap" href={chapterHref}>{t.work.whole}</a>
        {complete && <a className="kb-link kb-tap" href="#/courses" onClick={() => setSession(null)}>{t.session.other}</a>}
      </div>
    </>
  );
}
