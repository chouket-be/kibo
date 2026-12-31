import { Glyph, type GlyphName } from './Kibo';
import { KiboMark } from './KiboMark';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { useActiveCourses } from '../store/useActiveCourses';
import { useStudyStore } from '../store/useStudyStore';
import { Route } from '../utils/router';

export type Entry = 'hub' | 'schedule' | 'courses' | 'review' | 'profile';

/** The entry a screen belongs to. */
const entryOf = (route: Route): Entry => {
  switch (route.name) {
    case 'hub':
    case 'schedule':
    case 'profile':
    case 'review':
      return route.name;
    case 'errors':
      return 'review';
    case 'work':
      return 'schedule';
    case 'session':
    case 'feedback':
      return 'profile';
    default:
      return 'courses';
  }
};

/** The five entries, the same beside the page and, on a phone, under it. */
export function useEntries(route: Route) {
  const { t } = useI18n();
  const { chapters } = useActiveCourses();
  const due = useStudyStore().getDueCardKeys(chapters).length;
  const current = entryOf(route);
  const entries: { id: Entry; href: string; glyph: GlyphName; label: string; count?: number }[] = [
    { id: 'hub', href: '#/', glyph: 'home', label: t.common.today },
    { id: 'schedule', href: '#/schedule', glyph: 'planning', label: t.common.schedule },
    { id: 'courses', href: '#/courses', glyph: 'courses', label: t.nav.courses },
    { id: 'review', href: '#/review', glyph: 'review', label: t.nav.review, count: due },
    { id: 'profile', href: '#/profile', glyph: 'settings', label: t.nav.profile },
  ];
  return entries.map((e) => ({ ...e, current: current === e.id ? ('page' as const) : undefined }));
}

export function Sidebar({ route, onOpenSearch }: { route: Route; onOpenSearch: () => void }) {
  const { t } = useI18n();
  const { termConfig } = useCourseCatalog();
  const entries = useEntries(route);

  return (
    <aside className="kibo-sidebar" data-cq-theme="dark" aria-label={t.sidebar.primaryNav}>
      <a href="#/" className="kibo-brand" style={{ textDecoration: 'none' }}>
        <KiboMark height={26} label="" />
        <span className="kibo-wordmark">{termConfig.appName}</span>
        <img className="kibo-bookmark" src="./kibo/kibo-bookmark.svg" alt="" />
      </a>
      <nav className="kibo-nav">
        {entries.map((e) => (
          <a key={e.id} href={e.href} className="kibo-nav-item" aria-current={e.current}>
            <Glyph name={e.glyph} />
            <span>{e.label}</span>
            {!!e.count && <span className="kibo-nav-count">{e.count}</span>}
          </a>
        ))}
      </nav>
      <div className="kb-sidebar-foot">
        <button type="button" className="kibo-nav-item" onClick={onOpenSearch}>
          <Glyph name="search" />
          <span>{t.common.search}</span>
          <kbd className="kibo-nav-note">⌘K</kbd>
        </button>
      </div>
    </aside>
  );
}
