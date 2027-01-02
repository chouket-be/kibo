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
  const { courses, engine, isCustom } = useCourseCatalog();
  const [app] = usePoll<AppState>('/api/app', 5000);
  if (!courses.length && !engine.present) return <EmptyHub />;
  // Courses the student imported: Tiwi knows no page of theirs to read again
  const imported = engine.connected && isCustom && courses.length > 0 && app?.settings.exams.length === 0;
  return (
    <>
      <PageHeader title={t.nav.courses} />
      <HubCourses titled={false}>{engine.present && <Unprepared app={app} />}</HubCourses>
      {engine.present && <Update />}
      {imported && (
        <p className="kb-caption">
          {t.usage.imported} <a className="kb-link" href={routeToHash({ name: 'course-setup', setupId: 'new' })}>{t.usage.connect}</a>
        </p>
      )}
      {engine.present && <Find />}
      <div>
        <a href="#/import" className="kb-link kb-tap">
          <Glyph name="import" />
          <span>{t.nav.importCourses}</span>
        </a>
      </div>
    </>
  );
}

/** Courses the engine knows but has not written a chapter of yet. */
function Unprepared({ app }: { app: AppState | null }) {
  const { t } = useI18n();
  const { courses, engine } = useCourseCatalog();
  const waiting = (app?.settings.exams ?? []).filter((e) => e.title && !courses.some((c) => c.id === e.id));
  if (!waiting.length) return null;
  return (
    <ul className="tiwi-course-list">
      {waiting.map((e) => (
        <li key={e.id}>
          <a className="kb-course-name" href={routeToHash({ name: 'course-setup', setupId: e.id })}>{e.title}</a>
          {engine.connected && app && (
            <span className="kb-caption">
              {app.prepare.running ? t.setup.preparing : app.prepare.errors.some((error) => error.courseId === e.id) ? t.setup.preparationFailed : t.setup.notPrepared}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
