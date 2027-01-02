import { Glyph, PageHeader } from '../components/Tiwi';
import { Find } from '../engine/Find';
import { Update } from '../engine/Update';
import type { AppState } from '../engine/setup';
import { usePoll } from '../engine/usePoll';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { routeToHash } from '../utils/router';
import { EmptyHub } from './EmptyHub';
import { HubCourses } from './HubCourses';

export function CoursesView() {
  const { t } = useI18n();
  const { courses, engine } = useCourseCatalog();
  if (!courses.length && !engine.present) return <EmptyHub />;
  return (
    <>
      <PageHeader title={t.nav.courses} />
      <HubCourses titled={false}>{engine.present && <Unprepared />}</HubCourses>
      {engine.present && <Update />}
      {engine.present && <Find />}
      <div>
        <a href="#/import" className="kb-link">
          <Glyph name="import" />
          <span>{t.nav.importCourses}</span>
        </a>
      </div>
    </>
  );
}

/** Courses the engine knows but has not written a chapter of yet. */
function Unprepared() {
  const { t } = useI18n();
  const { courses } = useCourseCatalog();
  const [app] = usePoll<AppState>('/api/app', 5000);
  const waiting = (app?.settings.exams ?? []).filter((e) => e.title && !courses.some((c) => c.id === e.id));
  if (!waiting.length) return null;
  return (
    <ul className="tiwi-course-list">
      {waiting.map((e) => (
        <li key={e.id}>
          <a className="kb-course-name" href={routeToHash({ name: 'course-setup', setupId: e.id })}>{e.title}</a>
          <span className="kb-caption">{t.setup.preparing}</span>
        </li>
      ))}
    </ul>
  );
}
