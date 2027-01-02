import { Handoff, savedAssistant } from '../assistant/Handoff';
import { OwnChapter } from '../components/OwnChapter';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import type { CourseMeta, PlannedChapter } from '../types/course';
import { chapterMessage } from '../utils/assistantMessages';
import { validateAssistantImport } from '../utils/importValidation';

/** A chapter still to write: the student types it, or has their assistant write it. */
export function WriteChapter({ course, chapter }: { course: CourseMeta; chapter: PlannedChapter }) {
  const { lang, t } = useI18n();
  const { engine, importJsonText, isEngineCourse } = useCourseCatalog();
  const take = async (raw: string) => {
    const checked = validateAssistantImport(raw);
    if (!checked.ok) return checked;
    const { bundle } = checked;
    if (bundle.kind !== 'chapter-bundle' || bundle.courseId !== course.id || bundle.chapter.id !== chapter.id) {
      return { errors: [`Expected kind "chapter-bundle" with courseId "${course.id}" and chapter id "${chapter.id}".`] };
    }
    const res = await importJsonText(raw);
    return res.ok ? null : 'errors' in res ? res : { errors: res.losses };
  };
  return (
    <section className="kb-stack kb-narrow">
      <h1 className="kb-heading">{fmt(t.web.writeTitle, { n: chapter.num, title: chapter.title })}</h1>
      <OwnChapter key={chapter.id} course={course} chapter={chapter} />
      {!engine.present && savedAssistant() !== null && (
        <details className="tiwi-disclosure">
          <summary>{t.web.withAssistant}</summary>
          <div className="kb-stack">
            <Handoff key={chapter.id} documents message={chapterMessage(t.importView.promptChapter, t.importView.noneYet, course, chapter, lang)} onAnswer={take} />
          </div>
        </details>
      )}
      {!isEngineCourse(course.id) && <a className="kb-link kb-tap" href="#/import?manual">{t.web.manualImport}</a>}
    </section>
  );
}
