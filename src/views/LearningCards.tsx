import { useState } from 'react';
import { Glyph } from '../components/Kibo';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { eraseCourse, eraseHabits } from '../store/journal';
import { ENOUGH, habitsOf, isEmptyCard, loadCard, paceOf, summaryOf } from '../store/learner';

/** What Kibo learned of the student: one card for them, one for each course, each erased on its own. */
export function LearningCards() {
  const { t } = useI18n();
  const { courses } = useCourseCatalog();
  const [card, setCard] = useState(loadCard);
  const habits = habitsOf(card, Date.now());
  const answers = (n: number) => (n === 1 ? t.learning.answersOne : fmt(t.learning.answers, { n }));
  const mostly = (mistake: string | undefined) => (t.learning.mostly as Record<string, string>)[mistake ?? ''];
  // The card is saved before the journal is cleared: it can be read again at once
  const erase = (job: Promise<void>) => {
    setCard(loadCard());
    void job.catch(() => {});
  };

  return (
    <section className="kb-stack kb-tight kb-measure">
      <h2 className="kb-heading">{t.learning.title}</h2>
      {!habits.answers && !summaryOf(card).length && <p className="kibo-empty">{t.learning.nothing}</p>}

      {habits.answers > 0 && (
        <Card name={t.learning.general} question={t.learning.eraseHabits} onErase={() => erase(eraseHabits())}>
          {habits.answers < ENOUGH ? (
            <span className="kb-caption">{fmt(t.learning.tooFew, { n: habits.answers })}</span>
          ) : (
            <>
              {habits.moment && <span>{t.learning.moment[habits.moment]}</span>}
              {habits.best && <span>{fmt(t.learning.best[habits.best.moment], { rate: habits.best.rate, other: habits.best.other })}</span>}
              {habits.daysPerWeek && <span>{habits.daysPerWeek === 1 ? t.learning.daysOne : fmt(t.learning.days, { n: habits.daysPerWeek })}</span>}
              {!!habits.helpShare && <span>{fmt(t.learning.help, { n: habits.helpShare })}</span>}
              {habits.hasty && <span>{t.learning.hasty}</span>}
              <span className="kb-caption">{[mostly(habits.mistake), answers(habits.answers)].filter(Boolean).join(' · ')}</span>
            </>
          )}
        </Card>
      )}

      {summaryOf(card).map((c) => {
        const course = courses.find((x) => x.id === c.courseId);
        const name = card.names[c.courseId] ?? { code: course?.code ?? c.courseId, title: course?.shortTitle ?? '' };
        const pace = paceOf(c);
        const [mistake] = Object.entries(c.mistakes).sort((a, b) => b[1] - a[1])[0] ?? [];
        return (
          <Card
            key={c.courseId}
            name={[name.code, name.title].filter(Boolean).join(' · ')}
            color={course?.colorVar}
            question={t.learning.eraseCourse}
            onErase={() => erase(eraseCourse(c.courseId))}
          >
            {c.answers < ENOUGH ? (
              <span className="kb-caption">{fmt(t.learning.tooFew, { n: c.answers })}</span>
            ) : (
              <>
                {c.firstTry > 0 && <span>{fmt(t.learning.firstTry, { n: Math.round((100 * c.firstRight) / c.firstTry) })}</span>}
                {pace !== undefined && (
                  <span>
                    {pace > 1.15 ? fmt(t.learning.slower, { n: Math.round((pace - 1) * 100) }) : pace < 0.85 ? fmt(t.learning.faster, { n: Math.round((1 - pace) * 100) }) : t.learning.onPace}
                  </span>
                )}
                <span className="kb-caption">{[mostly(mistake), answers(c.answers)].filter(Boolean).join(' · ')}</span>
              </>
            )}
          </Card>
        );
      })}

      {!isEmptyCard(card) && <p className="kb-caption">{t.learning.kept}</p>}
    </section>
  );
}

function Card({ name, color, question, onErase, children }: { name: string; color?: string; question: string; onErase: () => void; children: React.ReactNode }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  return (
    <div className="kibo-card kb-stack kb-tight">
      <span className="kb-row">
        {color && <span className="kibo-dot" style={{ background: color }} />}
        <strong>{name}</strong>
      </span>
      {children}
      {asking ? (
        <>
          <p>{question}</p>
          <div className="kb-row">
            <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => { setAsking(false); onErase(); }}>{t.learning.erase}</button>
            <button type="button" className="kibo-btn" onClick={() => setAsking(false)}>{t.common.cancel}</button>
          </div>
        </>
      ) : (
        <div>
          <button type="button" className="kb-link kb-tap" onClick={() => setAsking(true)} aria-label={fmt(t.learning.eraseAria, { name })}>
            <Glyph name="delete" />
            <span>{t.learning.erase}</span>
          </button>
        </div>
      )}
    </div>
  );
}
