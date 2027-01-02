import { Glyph, type GlyphName } from './Tiwi';
import { TiwiMark } from './TiwiMark';
import { useI18n } from '../i18n';
import { UsageBars } from '../engine/Usage';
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
  const { termConfig, engine } = useCourseCatalog();
  const entries = useEntries(route);
  const mac = typeof navigator !== 'undefined' && /^Mac/.test(navigator.platform);

  return (
    <aside className="tiwi-sidebar" aria-label={t.sidebar.primaryNav}>
      <a href="#/" className="tiwi-brand" style={{ textDecoration: 'none' }}>
        <TiwiMark height={26} label="" />
        <span className="tiwi-wordmark">{termConfig.appName}</span>
      </a>
      <nav className="tiwi-nav">
        {entries.map((e) => (
          <a key={e.id} href={e.href} className="tiwi-nav-item" aria-current={e.current}>
            <Glyph name={e.glyph} />
            <span>{e.label}</span>
            {!!e.count && <span className="tiwi-nav-count">{e.count}</span>}
          </a>
        ))}
      </nav>
      <div className="kb-sidebar-foot">
        {engine.connected && <UsageBars />}
        <button type="button" className="tiwi-nav-item" onClick={onOpenSearch} aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}>
          <Glyph name="search" />
          <span>{t.common.search}</span>
          <kbd className="tiwi-nav-note" aria-hidden="true">{mac ? '⌘K' : 'Ctrl+K'}</kbd>
        </button>
      </div>
    </aside>
  );
}
