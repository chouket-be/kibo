import { fmt, useI18n } from '../i18n';
import { saveCard, setLevel, useLearnerCard, type Level } from '../store/learner';
import type { CourseMeta } from '../types/course';
import { autoDifficulty } from '../utils/effort';

const CHOICES: (Level | undefined)[] = [undefined, 'easy', 'normal', 'hard'];

/** How hard this course is for the student: found for them, or set by them. */
export function Difficulty({ course }: { course: CourseMeta }) {
  const { t } = useI18n();
  const card = useLearnerCard();
  const chosen = card.levels[course.id];
  const auto = autoDifficulty(course, card);
  const level = t.difficulty.levels[auto.level].toLowerCase();
  const why = chosen
    ? t.difficulty.chosen[chosen]
    : auto.source === 'results'
      ? fmt(t.difficulty.fromResults, { level, rate: auto.rate! })
      : auto.source === 'agent'
        ? fmt(t.difficulty.fromAgent, { level })
        : t.difficulty.unknown;

  return (
    <section className="kibo-card kb-stack kb-tight">
      <strong>{t.difficulty.title}</strong>
      <div className="kb-row" role="group" aria-label={t.difficulty.title}>
        {CHOICES.map((c) => (
          <button
            key={c ?? 'auto'}
            type="button"
            className={c === chosen ? 'kibo-btn kibo-btn-primary' : 'kibo-btn'}
            aria-pressed={c === chosen}
            onClick={() => saveCard(setLevel(card, course.id, c))}
          >
            {c ? t.difficulty.levels[c] : t.difficulty.auto}
          </button>
        ))}
      </div>
      <span className="kb-caption">{why}</span>
    </section>
  );
}
