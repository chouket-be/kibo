import { useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { Glyph, StatusIcon } from './Tiwi';
import { fmt, useI18n } from '../i18n';
import { ownContent, PAIR_CUT, parsePairs, writeEngineChapter, writeOwnChapter, type OwnDraft } from '../store/catalogEdit';
import { useCourseCatalog } from '../store/courseStore';
import type { CourseMeta, PlannedChapter } from '../types/course';
import { checkMathBalance } from '../utils/importValidation';
import { importedBlock, splitLesson } from '../utils/lessonText';
import { pdfText } from '../utils/pdfText';
import { pptxText } from '../utils/pptxText';

const draftKey = (courseId: string, chapterId: string) => `tiwi:draft:${courseId}:${chapterId}`;

/** What is typed and not yet saved is kept on the device: a reload or a closed tab loses nothing. */
const storedDraft = (key: string): OwnDraft | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as OwnDraft | null;
  } catch {
    return null;
  }
};
const keepDraft = (key: string, draft: OwnDraft | null) => {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
  } catch {
    // A full storage: the text stays on screen
  }
};

const loneDollar = (text: string) => {
  const found: string[] = [];
  checkMathBalance(text, '', found);
  return found.length > 0;
};

type Props = { course: CourseMeta; chapter: Pick<PlannedChapter, 'id' | 'title'> };

/** The form of a saved chapter, folded away, unless something typed in it was not saved. */
export function EditOwnChapter({ course, chapter }: Props) {
  const { t } = useI18n();
  // As it was on arrival: saving must not close the form
  const [open] = useState(() => storedDraft(draftKey(course.id, chapter.id)) !== null);
  return (
    <details className="tiwi-disclosure kb-narrow" open={open}>
      <summary>{t.ownChapter.edit}</summary>
      <OwnChapter course={course} chapter={chapter} />
    </details>
  );
}

/** A chapter the student writes: lesson, cards and questions, without any assistant. */
export function OwnChapter({ course, chapter }: Props) {
  const { t } = useI18n();
  const f = t.ownChapter;
  const { editCatalog, ownCourses, isEngineCourse, termConfig } = useCourseCatalog();
  const key = draftKey(course.id, chapter.id);
  const own = ownCourses.find((c) => c.id === course.id)?.chapters.find((c) => c.id === chapter.id);
  // The saved chapter: the screen's lacks what was set aside, which saving again would then erase.
  const [draft, setDraft] = useState(() => storedDraft(key) ?? ownContent(own));
  const [toClear, setToClear] = useState<Parameters<typeof writeOwnChapter>[3] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [reading, setReading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  // From the latest text: a file is read while the student goes on typing
  const set = (patch: (now: OwnDraft) => Partial<OwnDraft>) => {
    setDraft((now) => {
      const next = { ...now, ...patch(now) };
      keepDraft(key, next);
      return next;
    });
    setSaved(false);
  };

  const addFile = async (file: File) => {
    const slides = /\.pptx$/i.test(file.name);
    if (!slides && !/\.pdf$/i.test(file.name)) return setErrors([f.wrongType]);
    const there = splitLesson(draft.lesson).some((s) => s.title === file.name.trim());
    if (there && !window.confirm(fmt(f.again, { name: file.name }))) return;
    setReading(true);
    // null: slides that cannot be read, here or in this browser
    const found = slides ? await pptxText(file).catch(() => null) : await pdfText(file).catch(() => '');
    setReading(false);
    if (found === null) return setErrors([f.badPptx]);
    // Pages that are only pictures give no text at all
    if (!found) return setErrors([f.noText]);
    setErrors([]);
    set((now) => ({ lesson: [now.lesson.trim(), importedBlock(file.name, found)].filter(Boolean).join('\n\n') }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const lists = (['cards', 'questions', 'exercises', 'glossary'] as const).map((name) => ({ name, ...parsePairs(draft[name]) }));
    const wrong = lists.flatMap(({ name, badLine, twice }) => (badLine ? [fmt(twice ? f.twice : f.badLine, { n: badLine, field: f[name] })] : []));
    // Where a formula is drawn, a single `$` cannot be saved: said here, naming the place
    if (splitLesson(draft.lesson).some((s) => loneDollar(s.markdown))) wrong.push(fmt(f.loneDollar, { where: f.lesson }));
    for (const name of ['questions', 'exercises'] as const) {
      const at = draft[name].split('\n').findIndex((line) => line.split(PAIR_CUT).some(loneDollar));
      if (at >= 0) wrong.push(fmt(f.loneDollar, { where: fmt(f.line, { field: f[name], n: at + 1 }) }));
    }
    if (wrong.length) return setErrors(wrong);
    const [cards, questions, exercises, glossary] = lists.map((list) => list.pairs);
    const text = {
      lessonTitle: f.lesson, explain: f.explain, exerciseTitle: f.exerciseTitle, lesson: draft.lesson,
      cards, questions, exercises, glossary,
    };
    if (!draft.lesson.trim() && !lists.some((list) => list.pairs.length)) {
      if (!own?.handWritten) return setErrors([f.empty]);
      setErrors([]);
      setToClear(text);
      return;
    }
    await save(text);
  };

  const save = async (text: Parameters<typeof writeOwnChapter>[3], clearing = false) => {
    const res = await editCatalog((current) =>
      isEngineCourse(course.id)
        ? writeEngineChapter(current, termConfig, course, chapter.id, text)
        : writeOwnChapter(current, course.id, chapter.id, text)
    );
    setErrors(res.ok ? [] : res.errors);
    setSaved(res.ok && !clearing);
    if (res.ok) keepDraft(key, null);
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
        <input ref={picker} type="file" hidden accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,.pptx" onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void addFile(file);
        }} />
        <button type="button" className="tiwi-btn" disabled={reading} onClick={() => picker.current?.click()}>
          <Glyph name="upload" />
          <span>{reading ? t.web.reading : f.addFile}</span>
        </button>
        <span className="kb-caption">{f.fileTypes}</span>
      </div>
      {field('cards', f.cards, f.pairHint)}
      {field('questions', f.questions, f.pairHint)}
      {field('exercises', f.exercises, f.exerciseHint)}
      {field('glossary', f.glossary, f.glossaryHint)}
      <div className="kb-row">
        <button type="submit" className="tiwi-btn tiwi-btn-primary">{t.common.save}</button>
        <span role="status" className="kb-caption">{saved ? t.common.saved : ''}</span>
      </div>
      {toClear && (
        <ConfirmDialog title={f.clearTitle} confirmLabel={t.common.remove} onCancel={() => setToClear(null)} onConfirm={() => {
          setToClear(null);
          void save(toClear, true);
        }}>
          <p>{f.clearBody}</p>
        </ConfirmDialog>
      )}
      {errors.length > 0 && (
        <div className="tiwi-error" role="alert">
          <StatusIcon name="error" />
          {errors.map((error) => <p key={error}>{error}</p>)}
        </div>
      )}
    </form>
  );
}
