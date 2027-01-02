import { useRef, useState, type FormEvent } from 'react';
import { Glyph, PageHeader, StatusIcon } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { addCourse, draftOf, minChapters, removeCourse, updateCourse, type CourseDraft } from '../store/catalogEdit';
import { useCourseCatalog } from '../store/courseStore';
import type { CourseMeta } from '../types/course';
import { routeToHash } from '../utils/router';
import { formatLongDate, getTodayDateStr } from '../utils/scheduleEngine';

const MAX_CHAPTERS = 40;
const EMPTY: CourseDraft = { code: '', title: '', date: '', time: '', professor: '', room: '', format: 'Written', chapters: [] };

interface CourseFormViewProps {
  /** Absent when adding a course. */
  course?: CourseMeta;
  onRemoved: (title: string) => void;
}

export function CourseFormView({ course, onRemoved }: CourseFormViewProps) {
  const { t, lang } = useI18n();
  const f = t.courseForm;
  const { termConfig, isCustom, editCatalog, engine } = useCourseCatalog();
  const today = getTodayDateStr();

  // As the form opened: an agent may change the course meanwhile, and only the student's changes are saved.
  const [before] = useState<CourseDraft>(() => (course ? draftOf(course) : EMPTY));
  const [min] = useState(() => (course ? minChapters(course) : 1));
  const [draft, setDraft] = useState(before);
  const [unknown, setUnknown] = useState(Boolean(course) && !before.date);
  // Longer than `count` after a chapter is removed: adding it back finds its name again.
  const [titles, setTitles] = useState<CourseDraft['chapters']>(before.chapters);
  const [count, setCount] = useState(course ? Math.max(1, before.chapters.length) : 8);
  const [countText, setCountText] = useState(String(count));
  const [details, setDetails] = useState(false);
  const [extend, setExtend] = useState(true);
  const [errors, setErrors] = useState<{ title?: boolean; date?: boolean; save?: string[] }>({});
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  const set = (patch: Partial<CourseDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const changeCount = (n: number) => {
    const next = Math.min(Math.max(MAX_CHAPTERS, min), Math.max(min, Number.isFinite(n) ? n : count));
    setCount(next);
    setCountText(String(next));
  };
  const defaultName = (i: number) => fmt(f.chapterDefault, { n: i + 1 });
  const date = unknown ? '' : draft.date;
  // The sample has its own dates: a first course opens a new session, long enough for the exam.
  const late = isCustom && date > termConfig.period.end;
  const back = course ? routeToHash({ name: 'course', courseId: course.id }) : '#/';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing = !draft.title.trim();
    const past = Boolean(date) && date < today && date !== before.date;
    setErrors({ title: missing, date: past });
    if (missing || past) {
      (missing ? titleRef : dateRef).current?.focus();
      return;
    }
    const after: CourseDraft = {
      ...draft,
      date,
      time: date ? draft.time : '',
      chapters: Array.from({ length: count }, (_, i) => ({
        ...(titles[i]?.id ? { id: titles[i].id } : {}),
        title: titles[i]?.title.trim() || (titles[i]?.id ? before.chapters[i].title : defaultName(i)),
      })),
    };
    const end = late && extend ? date : undefined;
    setBusy(true);
    let destination = back;
    const res = await editCatalog((current) => {
      if (course) return updateCourse(current, course.id, before, after, lang, end);
      const next = addCourse(current, after, today, lang, end, engine.courses.length > 0);
      const added = next.courses.find((item) => !current.isCustom || !current.courses.includes(item))!;
      destination = routeToHash({ name: 'course', courseId: added.id });
      return next;
    });
    setBusy(false);
    if (res.ok) window.location.hash = destination;
    else setErrors({ save: res.errors });
  };

  const remove = async () => {
    if (!course) return;
    // The undo lasts a moment; what was typed by hand exists nowhere else
    const ask = course.chapters.some((ch) => ch.handWritten) ? f.removeTyped : f.removeAsk;
    if (!window.confirm(fmt(ask, { title: course.title }))) return;
    setBusy(true);
    const res = await editCatalog((current) => removeCourse(current, course.id));
    setBusy(false);
    if (!res.ok) {
      setErrors({ save: res.errors });
      return;
    }
    onRemoved(course.title);
    window.location.hash = '#/';
  };

  return (
    <>
      <PageHeader title={course ? f.editTitle : f.addTitle} actions={<a className="kb-link kb-tap" href={back}><Glyph name="back" /> <span>{t.common.back}</span></a>} />
      <form className="kb-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="tiwi-card">
          <div className="tiwi-field">
            <label className="tiwi-label" htmlFor="cf-code">{f.code} {f.optional}</label>
            <input id="cf-code" type="text" className="tiwi-input" maxLength={24} autoComplete="off" value={draft.code} onChange={(e) => set({ code: e.target.value })} />
          </div>
          <div className="tiwi-field">
            <label className="tiwi-label" htmlFor="cf-title">{f.name}</label>
            <input
              ref={titleRef} id="cf-title" type="text" className="tiwi-input" maxLength={120} autoComplete="off" required
              aria-invalid={errors.title || undefined} aria-describedby={errors.title ? 'cf-title-error' : undefined}
              value={draft.title}
              onChange={(e) => { set({ title: e.target.value }); setErrors((x) => ({ ...x, title: false })); }}
            />
            {errors.title && <p className="tiwi-field-error kb-row" id="cf-title-error" role="alert"><StatusIcon name="error" />{f.nameMissing}</p>}
          </div>

          <div className="kb-pair">
            <div className="tiwi-field">
              <label className="tiwi-label" htmlFor="cf-date">{t.course.examDate}</label>
              <input
                ref={dateRef} id="cf-date" type="date" className="tiwi-input" min={today} disabled={unknown}
                aria-invalid={errors.date || undefined} aria-describedby={errors.date ? 'cf-date-error' : undefined}
                value={draft.date}
                onChange={(e) => { set({ date: e.target.value }); setErrors((x) => ({ ...x, date: false })); }}
              />
            </div>
            <div className="tiwi-field">
              <label className="tiwi-label" htmlFor="cf-time">{f.time}</label>
              <input id="cf-time" type="time" className="tiwi-input" disabled={unknown} value={draft.time} onChange={(e) => set({ time: e.target.value })} />
            </div>
          </div>
          {errors.date && <p className="tiwi-field-error kb-row" id="cf-date-error" role="alert"><StatusIcon name="error" />{f.datePast}</p>}
          <label className="tiwi-checkbox">
            <input type="checkbox" checked={unknown} onChange={(e) => { setUnknown(e.target.checked); setErrors((x) => ({ ...x, date: false })); }} />
            {f.dateUnknown}
          </label>
          {late && (
            <fieldset className="kb-fieldset tiwi-callout tiwi-exam" aria-describedby="cf-extend-why">
              <legend>{f.lateTitle}</legend>
              <p className="tiwi-page-lead" id="cf-extend-why">{f.lateBody}</p>
              <label className="tiwi-checkbox">
                <input type="radio" name="cf-extend" checked={extend} onChange={() => setExtend(true)} />
                {fmt(f.lateExtend, { date: formatLongDate(date, t.locale) })}
              </label>
              <label className="tiwi-checkbox">
                <input type="radio" name="cf-extend" checked={!extend} onChange={() => setExtend(false)} />
                {fmt(f.lateKeep, { date: formatLongDate(termConfig.period.end, t.locale) })}
              </label>
            </fieldset>
          )}

          <div className="tiwi-field">
            <label className="tiwi-label" htmlFor="cf-count">{f.chapterCount}</label>
            <div className="tiwi-stepper">
              <button type="button" className="tiwi-btn tiwi-btn-icon" aria-label={f.chapterLess} disabled={count <= min} onClick={() => changeCount(count - 1)}><Glyph name="minus" /></button>
              <input
                id="cf-count" type="text" className="tiwi-input" inputMode="numeric" value={countText}
                onChange={(e) => setCountText(e.target.value.replace(/\D/g, ''))}
                onBlur={() => changeCount(parseInt(countText, 10))}
                onKeyDown={(e) => { if (e.key === 'Enter') changeCount(parseInt(countText, 10)); }}
              />
              <button type="button" className="tiwi-btn tiwi-btn-icon" aria-label={f.chapterMore} disabled={count >= MAX_CHAPTERS} onClick={() => changeCount(count + 1)}><Glyph name="plus" /></button>
            </div>
          </div>

          <div>
            <button type="button" className="tiwi-btn" aria-expanded={details} aria-controls="cf-details" onClick={() => setDetails(!details)}>
              {f.details}
            </button>
          </div>
          <div className="kb-stack" id="cf-details" hidden={!details}>
            <div className="tiwi-field">
              <label className="tiwi-label" htmlFor="cf-professor">{f.professor}</label>
              <input id="cf-professor" type="text" className="tiwi-input" maxLength={80} autoComplete="off" value={draft.professor} onChange={(e) => set({ professor: e.target.value })} />
            </div>
            <div className="tiwi-field">
              <label className="tiwi-label" htmlFor="cf-room">{f.room}</label>
              <input id="cf-room" type="text" className="tiwi-input" maxLength={60} autoComplete="off" value={draft.room} onChange={(e) => set({ room: e.target.value })} />
            </div>
            <fieldset className="kb-fieldset">
              <legend>{f.format}</legend>
              <div className="kb-row">
                {(['Written', 'Oral'] as const).map((v) => (
                  <label key={v} className="tiwi-checkbox">
                    <input type="radio" name="cf-format" checked={draft.format === v} onChange={() => set({ format: v })} />
                    {v === 'Oral' ? f.oral : f.written}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="kb-fieldset">
              <legend>{f.chapters}</legend>
              <div className="tiwi-field">
                {Array.from({ length: count }, (_, i) => (
                  <input
                    key={i} type="text" className="tiwi-input" maxLength={120} autoComplete="off"
                    aria-label={fmt(f.chapterNameAria, { n: i + 1 })}
                    placeholder={defaultName(i)}
                    value={titles[i]?.title ?? ''}
                    onChange={(e) => {
                      const next = Array.from({ length: Math.max(titles.length, i + 1) }, (_x, j) => titles[j] ?? { title: '' });
                      next[i] = { ...next[i], title: e.target.value };
                      setTitles(next);
                    }}
                  />
                ))}
              </div>
            </fieldset>
          </div>
        </div>

        {errors.save && (
          <div className="tiwi-error" role="alert">
            <strong>{f.notSaved}</strong>
            {errors.save.slice(0, 5).map((x, i) => <span key={i}>{x}</span>)}
          </div>
        )}
        <div className="kb-row kb-split">
          <button type="submit" className="tiwi-btn tiwi-btn-primary" disabled={busy}>{course ? t.common.save : f.add}</button>
          {course && <button type="button" className="tiwi-btn tiwi-btn-danger" disabled={busy} onClick={() => void remove()}><Glyph name="delete" /><span>{f.remove}</span></button>}
        </div>
      </form>
    </>
  );
}
