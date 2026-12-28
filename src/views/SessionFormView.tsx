import { useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../i18n';
import { updateSession } from '../store/catalogEdit';
import { useCourseCatalog } from '../store/courseStore';

export function SessionFormView() {
  const { t } = useI18n();
  const f = t.sessionForm;
  const { termConfig, editCatalog } = useCourseCatalog();
  const [session, setSession] = useState({ name: termConfig.sessionTitle, start: termConfig.period.start, end: termConfig.period.end });
  const [errors, setErrors] = useState<{ name?: boolean; dates?: boolean; save?: string[] }>({});
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<typeof session>) => {
    setSession((s) => ({ ...s, ...patch }));
    setErrors({});
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = !session.name.trim();
    const dates = !session.start || !session.end || session.end < session.start;
    setErrors({ name, dates });
    if (name || dates) {
      (name ? nameRef : endRef).current?.focus();
      return;
    }
    setBusy(true);
    const res = await editCatalog((current) => updateSession(current, session));
    setBusy(false);
    if (res.ok) window.location.hash = '#/';
    else setErrors({ save: res.errors });
  };

  return (
    <div className="desk-form">
      <a className="desk-link" href="#/">← {t.common.back}</a>
      <h1 className="page-title">{f.title}</h1>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <div className="desk-form-card">
          <div className="desk-field">
            <label htmlFor="sf-name">{f.name}</label>
            <input
              ref={nameRef} id="sf-name" type="text" maxLength={80} autoComplete="off" required value={session.name}
              aria-invalid={errors.name || undefined} aria-describedby={errors.name ? 'sf-name-error' : undefined}
              onChange={(e) => set({ name: e.target.value })}
            />
            {errors.name && <p className="desk-error" id="sf-name-error" role="alert">{f.nameMissing}</p>}
          </div>
          <div className="desk-field">
            <label htmlFor="sf-start">{f.start}</label>
            <input id="sf-start" type="date" value={session.start} onChange={(e) => set({ start: e.target.value })} />
          </div>
          <div className="desk-field">
            <label htmlFor="sf-end">{f.end}</label>
            <input
              ref={endRef} id="sf-end" type="date" value={session.end}
              aria-invalid={errors.dates || undefined} aria-describedby={errors.dates ? 'sf-end-error' : undefined}
              onChange={(e) => set({ end: e.target.value })}
            />
            {errors.dates && <p className="desk-error" id="sf-end-error" role="alert">{f.datesWrong}</p>}
          </div>
        </div>
        {errors.save && (
          <div className="callout callout-warn" role="alert">
            <div className="callout-label">{t.courseForm.notSaved}</div>
            <div className="callout-body">{errors.save.slice(0, 5).map((x, i) => <p key={i}>{x}</p>)}</div>
          </div>
        )}
        <div className="desk-form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>{t.common.save}</button>
        </div>
      </form>
    </div>
  );
}
