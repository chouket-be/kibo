import { Glyph } from '../components/Tiwi';
import { useI18n } from '../i18n';
import { useActiveCourses } from '../store/useActiveCourses';
import { useStudyStore } from '../store/useStudyStore';
import { collectErrors } from '../utils/errors';

/** Cards and mistakes are the two halves of one screen. */
export function ReviewTabs({ current }: { current: 'review' | 'errors' }) {
  const { t } = useI18n();
  const { chapters } = useActiveCourses();
  const { state, getDueCardKeys } = useStudyStore();
  const errors = collectErrors(state, Date.now(), undefined, chapters);
  const tabs = [
    { id: 'review', label: t.nav.cardsTab, glyph: 'flashcards' as const, count: getDueCardKeys(chapters).length },
    { id: 'errors', label: t.nav.errorsTab, glyph: 'revisit' as const, count: errors.questions.length + errors.exercises.length },
  ];
  return (
    <nav className="tiwi-tabs" aria-label={t.nav.review}>
      {tabs.map((tab) => (
        <a key={tab.id} href={`#/${tab.id}`} className="tiwi-tab" aria-current={current === tab.id ? 'page' : undefined}>
          <Glyph name={tab.glyph} />
          <span>{tab.label}</span>
          {tab.count > 0 && <span className="kb-num kb-caption">{tab.count}</span>}
        </a>
      ))}
    </nav>
  );
}
