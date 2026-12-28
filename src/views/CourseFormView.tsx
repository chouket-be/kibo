import { useRef, useState, type FormEvent } from 'react';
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
  const { termConfig, isCustom, editCatalog } = useCourseCatalog();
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
    const res = await editCatalog((current) =>
      course ? updateCourse(current, course.id, before, after, lang, end) : addCourse(current, after, today, lang, end)
    );
    setBusy(false);
    if (res.ok) window.location.hash = back;
    else setErrors({ save: res.errors });
  };

  const remove = async () => {
    if (!course) return;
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
    <div className="desk-form">
      <a className="desk-link" href={back}>← {t.common.back}</a>
      <h1 className="page-title">{course ? f.editTitle : f.addTitle}</h1>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <div className="desk-form-card">
          <div className="desk-field">
            <label htmlFor="cf-code">{f.code} <span className="muted">{f.optional}</span></label>
            <input id="cf-code" type="text" className="short" maxLength={24} autoComplete="off" value={draft.code} onChange={(e) => set({ code: e.target.value })} />
          </div>
          <div className="desk-field">
            <label htmlFor="cf-title">{f.name}</label>
            <input
              ref={titleRef} id="cf-title" type="text" maxLength={120} autoComplete="off" required
              aria-invalid={errors.title || undefined} aria-describedby={errors.title ? 'cf-title-error' : undefined}
              value={draft.title}
              onChange={(e) => { set({ title: e.target.value }); setErrors((x) => ({ ...x, title: false })); }}
            />
            {errors.title && <p className="desk-error" id="cf-title-error" role="alert">{f.nameMissing}</p>}
          </div>

          <div className="desk-field">
            <div className="desk-pair">
              <div className="desk-field">
                <label htmlFor="cf-date">{t.course.examDate}</label>
                <input
                  ref={dateRef} id="cf-date" type="date" min={today} disabled={unknown}
                  aria-invalid={errors.date || undefined} aria-describedby={errors.date ? 'cf-date-error' : undefined}
                  value={draft.date}
                  onChange={(e) => { set({ date: e.target.value }); setErrors((x) => ({ ...x, date: false })); }}
                />
              </div>
              <div className="desk-field">
                <label htmlFor="cf-time">{f.time}</label>
                <input id="cf-time" type="time" disabled={unknown} value={draft.time} onChange={(e) => set({ time: e.target.value })} />
              </div>
            </div>
            {errors.date && <p className="desk-error" id="cf-date-error" role="alert">{f.datePast}</p>}
            <label className="desk-check">
              <input type="checkbox" checked={unknown} onChange={(e) => { setUnknown(e.target.checked); setErrors((x) => ({ ...x, date: false })); }} />
              {f.dateUnknown}
            </label>
            {late && (
              <fieldset className="desk-extend" aria-describedby="cf-extend-why">
                <legend>{f.lateTitle}</legend>
                <p id="cf-extend-why">{f.lateBody}</p>
                <label className="desk-check">
                  <input type="radio" name="cf-extend" checked={extend} onChange={() => setExtend(true)} />
                  {fmt(f.lateExtend, { date: formatLongDate(date, t.locale) })}
                </label>
                <label className="desk-check">
                  <input type="radio" name="cf-extend" checked={!extend} onChange={() => setExtend(false)} />
                  {fmt(f.lateKeep, { date: formatLongDate(termConfig.period.end, t.locale) })}
                </label>
              </fieldset>
            )}
          </div>

          <div className="desk-field">
            <label htmlFor="cf-count">{f.chapterCount}</label>
            <div className="desk-stepper">
              <button type="button" aria-label={f.chapterLess} disabled={count <= min} onClick={() => changeCount(count - 1)}>−</button>
              <input
                id="cf-count" type="text" inputMode="numeric" value={countText}
                onChange={(e) => setCountText(e.target.value.replace(/\D/g, ''))}
                onBlur={() => changeCount(parseInt(countText, 10))}
                onKeyDown={(e) => { if (e.key === 'Enter') changeCount(parseInt(countText, 10)); }}
              />
              <button type="button" aria-label={f.chapterMore} disabled={count >= MAX_CHAPTERS} onClick={() => changeCount(count + 1)}>+</button>
            </div>
          </div>

          <button type="button" className="desk-link" aria-expanded={details} aria-controls="cf-details" onClick={() => setDetails(!details)}>
            {details ? '−' : '+'} {f.details}
          </button>
          <div className="desk-form-details" id="cf-details" hidden={!details}>
            <div className="desk-field">
              <label htmlFor="cf-professor">{f.professor}</label>
              <input id="cf-professor" type="text" maxLength={80} autoComplete="off" value={draft.professor} onChange={(e) => set({ professor: e.target.value })} />
            </div>
            <div className="desk-field">
              <label htmlFor="cf-room">{f.room}</label>
              <input id="cf-room" type="text" maxLength={60} autoComplete="off" value={draft.room} onChange={(e) => set({ room: e.target.value })} />
            </div>
            <fieldset>
              <legend>{f.format}</legend>
              <div className="desk-segmented">
                {(['Written', 'Oral'] as const).map((v) => (
                  <label key={v}>
                    <input type="radio" name="cf-format" checked={draft.format === v} onChange={() => set({ format: v })} />
                    {v === 'Oral' ? f.oral : f.written}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{f.chapters}</legend>
              <div className="desk-form-chapters">
                {Array.from({ length: count }, (_, i) => (
                  <input
                    key={i} type="text" maxLength={120} autoComplete="off"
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
          <div className="callout callout-warn" role="alert">
            <div className="callout-label">{f.notSaved}</div>
            <div className="callout-body">{errors.save.slice(0, 5).map((x, i) => <p key={i}>{x}</p>)}</div>
          </div>
        )}
        <div className="desk-form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>{course ? t.common.save : f.add}</button>
          {course && <button type="button" className="desk-link danger" disabled={busy} onClick={() => void remove()}>{f.remove}</button>}
        </div>
      </form>
    </div>
  );
}
