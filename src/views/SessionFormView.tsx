import { useRef, useState, type FormEvent } from 'react';
import { Glyph, PageHeader, StatusIcon } from '../components/Kibo';
import { useI18n } from '../i18n';
import { updateSession } from '../store/catalogEdit';
import { useCourseCatalog } from '../store/courseStore';

export function SessionFormView() {
  const { t } = useI18n();
  const f = t.sessionForm;
  const { termConfig, isCustom, editCatalog } = useCourseCatalog();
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
    <>
      <PageHeader title={f.title} actions={<a className="kb-link kb-tap" href="#/"><Glyph name="back" /> <span>{t.common.back}</span></a>} />
      <form className="kb-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="kibo-card">
          <div className="kibo-field">
            <label className="kibo-label" htmlFor="sf-name">{f.name}</label>
            <input
              ref={nameRef} id="sf-name" type="text" className="kibo-input" maxLength={80} autoComplete="off" required value={session.name}
              aria-invalid={errors.name || undefined} aria-describedby={errors.name ? 'sf-name-error' : undefined}
              onChange={(e) => set({ name: e.target.value })}
            />
            {errors.name && <p className="kibo-field-error kb-row" id="sf-name-error" role="alert"><StatusIcon name="error" />{f.nameMissing}</p>}
          </div>
          <div className="kibo-field">
            <label className="kibo-label" htmlFor="sf-start">{f.start}</label>
            <input id="sf-start" type="date" className="kibo-input" value={session.start} onChange={(e) => set({ start: e.target.value })} />
          </div>
          <div className="kibo-field">
            <label className="kibo-label" htmlFor="sf-end">{f.end}</label>
            <input
              ref={endRef} id="sf-end" type="date" className="kibo-input" value={session.end}
              aria-invalid={errors.dates || undefined} aria-describedby={errors.dates ? 'sf-end-error' : undefined}
              onChange={(e) => set({ end: e.target.value })}
            />
            {errors.dates && <p className="kibo-field-error kb-row" id="sf-end-error" role="alert"><StatusIcon name="error" />{f.datesWrong}</p>}
          </div>
        </div>
        {errors.save && (
          <div className="kibo-error" role="alert">
            <strong>{t.courseForm.notSaved}</strong>
            {errors.save.slice(0, 5).map((x, i) => <span key={i}>{x}</span>)}
          </div>
        )}
        <div className="kb-row">
          <button type="submit" className="kibo-btn kibo-btn-primary" disabled={busy}>{t.common.save}</button>
          {isCustom && !window.atelierInstaller && <a className="kb-link kb-tap" href="#/setup/1">{t.setup.review}</a>}
        </div>
      </form>
    </>
  );
}
