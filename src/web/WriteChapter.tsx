import { Handoff } from '../assistant/Handoff';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import type { CourseMeta, PlannedChapter } from '../types/course';
import { chapterMessage } from '../utils/assistantMessages';
import { validateImportJson } from '../utils/importValidation';

/** A chapter still to write, in the browser: the student's assistant writes it, Tiwi takes it in. */
export function WriteChapter({ course, chapter }: { course: CourseMeta; chapter: PlannedChapter }) {
  const { lang, t } = useI18n();
  const { importJsonText } = useCourseCatalog();
  const take = async (raw: string) => {
    const checked = validateImportJson(raw);
    if (!checked.ok) return checked.errors;
    const { bundle } = checked;
    if (bundle.kind !== 'chapter-bundle' || bundle.courseId !== course.id || bundle.chapter.id !== chapter.id) {
      return [`Expected kind "chapter-bundle" with courseId "${course.id}" and chapter id "${chapter.id}".`];
    }
    const res = await importJsonText(raw);
    return res.ok ? null : 'errors' in res ? res.errors : res.losses;
  };
  return (
    <section className="kb-stack kb-narrow">
      <h1 className="kb-heading">{fmt(t.web.writeTitle, { n: chapter.num, title: chapter.title })}</h1>
      <Handoff key={chapter.id} documents message={chapterMessage(t.importView.promptChapter, t.importView.noneYet, course, chapter, lang)} onAnswer={take} />
      <a className="kb-link kb-tap" href="#/import">{t.web.manualImport}</a>
    </section>
  );
}
