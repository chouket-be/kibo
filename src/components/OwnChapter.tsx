import { useRef, useState, type FormEvent } from 'react';
import { Glyph, StatusIcon } from './Tiwi';
import { fmt, useI18n } from '../i18n';
import { ownContent, parsePairs, writeEngineChapter, writeOwnChapter, type OwnDraft } from '../store/catalogEdit';
import { useCourseCatalog } from '../store/courseStore';
import type { CourseMeta, PlannedChapter } from '../types/course';
import { pdfText } from '../utils/pdfText';

/** What is typed and not yet saved survives a change of page, until the app closes. */
const drafts = new Map<string, OwnDraft>();

/** A chapter the student writes: lesson, cards and questions, without any assistant. */
export function OwnChapter({ course, chapter }: { course: CourseMeta; chapter: Pick<PlannedChapter, 'id' | 'title'> }) {
  const { t } = useI18n();
  const f = t.ownChapter;
  const { editCatalog, ownCourses, isEngineCourse, termConfig } = useCourseCatalog();
  const key = `${course.id}:${chapter.id}`;
  // The saved chapter: the screen's lacks what was set aside, which saving again would then erase.
  const [draft, setDraft] = useState(
    () => drafts.get(key) ?? ownContent(ownCourses.find((c) => c.id === course.id)?.chapters.find((c) => c.id === chapter.id))
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [reading, setReading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  // From the latest text: a PDF is read while the student goes on typing
  const set = (patch: (now: OwnDraft) => Partial<OwnDraft>) => {
    setDraft((now) => {
      const next = { ...now, ...patch(now) };
      drafts.set(key, next);
      return next;
    });
    setSaved(false);
  };

  const addPdf = async (file: File) => {
    setReading(true);
    const found = await pdfText(file).catch(() => '');
    setReading(false);
    // Pages that are only pictures give no text at all
    if (!found) return setErrors([f.scannedPdf]);
    setErrors([]);
    // A `$` of the document is not the start of a formula
    set((now) => ({ lesson: [now.lesson.trim(), found.replace(/\$/g, '\\$')].filter(Boolean).join('\n\n') }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const lists = (['cards', 'questions', 'exercises', 'glossary'] as const).map((name) => ({ name, ...parsePairs(draft[name]) }));
    const wrong = lists.flatMap(({ name, badLine }) => (badLine ? [fmt(f.badLine, { n: badLine, field: f[name] })] : []));
    if (wrong.length) return setErrors(wrong);
    const [cards, questions, exercises, glossary] = lists.map((list) => list.pairs);
    const text = {
      lessonTitle: f.lessonTitle, explain: f.explain, exerciseTitle: f.exerciseTitle, lesson: draft.lesson,
      cards, questions, exercises, glossary,
    };
    const res = await editCatalog((current) =>
      isEngineCourse(course.id)
        ? writeEngineChapter(current, termConfig, course, chapter.id, text)
        : writeOwnChapter(current, course.id, chapter.id, text)
    );
    setErrors(res.ok ? [] : res.errors);
    setSaved(res.ok);
    if (res.ok) drafts.delete(key);
  };

  const field = (name: keyof OwnDraft, label: string, hint: string) => (
    <label className="tiwi-field">
      <span className="tiwi-label">{label}</span>
      <textarea className="tiwi-input kb-textarea" value={draft[name]} onChange={(e) => { const { value } = e.target; set(() => ({ [name]: value })); }} />
      <span className="kb-caption">{hint}</span>
    </label>
  );

  return (
    <form className="kb-stack" onSubmit={(e) => void submit(e)}>
      {field('lesson', f.lesson, f.lessonHint)}
      <div>
        <input ref={picker} type="file" hidden accept="application/pdf,.pdf" onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void addPdf(file);
        }} />
        <button type="button" className="tiwi-btn" disabled={reading} onClick={() => picker.current?.click()}>
          <Glyph name="upload" />
          <span>{reading ? t.web.reading : f.addPdf}</span>
        </button>
      </div>
      {field('cards', f.cards, f.pairHint)}
      {field('questions', f.questions, f.pairHint)}
      {field('exercises', f.exercises, f.exerciseHint)}
      {field('glossary', f.glossary, f.glossaryHint)}
      <div className="kb-row">
        <button type="submit" className="tiwi-btn tiwi-btn-primary">{t.common.save}</button>
        <span role="status" className="kb-caption">{saved ? t.common.saved : ''}</span>
      </div>
      {errors.length > 0 && (
        <div className="tiwi-error" role="alert">
          <StatusIcon name="error" />
          {errors.map((error) => <p key={error}>{error}</p>)}
        </div>
      )}
    </form>
  );
}
