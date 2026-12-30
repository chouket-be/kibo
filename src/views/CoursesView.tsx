import { PageHeader } from '../components/Kibo';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { EmptyHub } from './EmptyHub';
import { HubCourses } from './HubCourses';

export function CoursesView() {
  const { t } = useI18n();
  const { courses } = useCourseCatalog();
  if (!courses.length) return <EmptyHub />;
  return (
    <>
      <PageHeader title={t.nav.courses} />
      <HubCourses titled={false} />
      <div>
        <a href="#/import" className="kb-link">{t.nav.importCourses}</a>
      </div>
    </>
  );
}
