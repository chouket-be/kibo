import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { CopyErrorsButton } from '../../components/CopyErrorsButton';
import { Chip, Glyph } from '../../components/Kibo';
import { fmt, useI18n } from '../../i18n';
import { sameName } from '../../store/catalogEdit';
import { useCourseCatalog } from '../../store/courseStore';
import { routeToHash } from '../../utils/router';
import { setupMessage } from '../../utils/setupMessage';
import { courseNames } from '../../utils/timetable';
import type { StepProps } from './SetupView';

export function StepCourses({ draft, onChange }: StepProps) {
  const { t, lang } = useI18n();
  const f = t.setup.courses;
  const { courses, importSetupAnswer } = useCourseCatalog();
  const { period, helper } = draft;
  const names = courseNames(draft.classes.filter(({ day }) => typeof day === 'number' || (day >= period.start && day <= period.end)));
  const message = setupMessage(draft, names, lang);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'blocked'>('idle');
  const [shown, setShown] = useState(false);
  const [answer, setAnswer] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [atRisk, setAtRisk] = useState<{ text: string; losses: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const chapters = courses.reduce((n, c) => n + new Set([...c.plannedChapters, ...c.chapters].map((ch) => ch.id)).size, 0);

  useEffect(() => {
    if (copy !== 'blocked') return;
    messageRef.current?.focus();
    messageRef.current?.select();
  }, [copy]);

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopy('copied');
    } catch {
      setShown(true);
      setCopy('blocked');
    }
  };

  const use = async (text: string, accepted?: string[]) => {
    if (!text.trim()) return;
    setBusy(true);
    const res = await importSetupAnswer(text, accepted);
    setBusy(false);
    setAtRisk(!res.ok && 'losses' in res ? { text, losses: res.losses } : null);
    setErrors(!res.ok && 'errors' in res ? res.errors : []);
    if (res.ok) setAnswer('');
    // The result comes under the main button on a phone.
    window.setTimeout(() => resultRef.current?.scrollIntoView({ block: 'center' }), 50);
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setAnswer(text);
      await use(text);
    } catch {
      setErrors([t.importView.readError]);
    }
  };

  const missing = names.filter((name) => !courses.some((c) => sameName(c.title, name)));

  return (
    <>
      <div className="kb-setup-pick">
        {(['assistant', 'self'] as const).map((who) => (
          <button key={who} type="button" aria-pressed={helper === who} onClick={() => onChange({ helper: who })}>
            <strong>
              {who === 'assistant' ? f.helper : f.self}
              {who === 'assistant' && <span className="kibo-chip kibo-chip-act">{f.advised}</span>}
            </strong>
            <span>{who === 'assistant' ? f.helperLead : f.selfLead}</span>
          </button>
        ))}
      </div>

      {helper === 'assistant' ? (
        <ol className="kb-setup-how">
          <li>
            <p>{f.copyStep}</p>
            <div className="kb-row">
              <button type="button" className="kibo-btn" onClick={() => void copyMessage()}><Glyph name="copy" /><span aria-live="polite">{copy === 'copied' ? f.copied : f.copy}</span></button>
              {!shown && <button type="button" className="kb-link kb-tap" onClick={() => setShown(true)}>{f.show}</button>}
            </div>
            {copy === 'blocked' && <p role="alert">{f.blocked}</p>}
            {shown && <textarea ref={messageRef} className="kibo-input kb-paste" rows={8} readOnly value={message} aria-label={f.show} />}
          </li>
          <li><p>{f.sendStep}</p></li>
          <li>
            <label htmlFor="setup-answer">{f.pasteStep}</label>
            <textarea
              id="setup-answer" className="kibo-input kb-paste" rows={4} spellCheck={false} placeholder={f.paste} value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                setErrors([]);
              }}
              onDrop={(e) => {
                if (!e.dataTransfer.files.length) return;
                e.preventDefault();
                void readFile(e.dataTransfer.files[0]);
              }}
            />
            <div className="kb-row">
              <button type="button" className="kibo-btn" disabled={busy || !answer.trim()} data-setup-pending={(answer.trim() && !errors.length) || undefined} onClick={() => void use(answer)}>{f.use}</button>
              <button type="button" className="kb-link kb-tap" onClick={() => fileRef.current?.click()}>{f.file}</button>
              <input
                ref={fileRef} type="file" accept="application/json,.json,.txt" hidden
                onChange={(e) => {
                  void readFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <div ref={resultRef}>
            {errors.length > 0 && (
              <div className="kibo-error" role="alert">
                <strong>{f.wrong}</strong>
                <ul className="kb-errors">{errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}</ul>
                <div><CopyErrorsButton errors={errors} /></div>
              </div>
            )}
            <div role="status">
              {courses.length > 0 && !errors.length && (
                <div className="kb-setup-found">
                  <strong>{fmt(f.ready, {
                    courses: fmt(courses.length === 1 ? f.courseOne : f.courseMany, { n: courses.length }),
                    chapters: fmt(chapters === 1 ? f.chapterOne : f.chapterMany, { n: chapters }),
                  })}</strong>
                  <span>{courses.map((c) => c.title).join(', ')}</span>
                </div>
              )}
            </div>
            </div>
          </li>
        </ol>
      ) : (
        <>
          {courses.length > 0 && (
            <div className="kb-setup-field">
              <span className="kibo-label">{f.yours}</span>
              <ul className="kb-setup-lines">
                {courses.map((c) => <li key={c.id}><strong>{c.title}</strong><Chip tone="ok" icon="mastered">{f.done}</Chip></li>)}
              </ul>
            </div>
          )}
          {missing.length > 0 && (
            <div className="kb-setup-field">
              <span className="kibo-label">{f.found}</span>
              <ul className="kb-setup-lines">
                {missing.map((title) => (
                  <li key={title}>
                    <strong>{title}</strong>
                    <a className="kb-link kb-tap" href={routeToHash({ name: 'course-new', fromSetup: true, title })} aria-label={fmt(f.completeNamed, { name: title })}>{f.complete}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <a className="kb-link kb-tap" href={routeToHash({ name: 'course-new', fromSetup: true })}>{f.add}</a>
        </>
      )}

      {atRisk && (
        <ConfirmDialog title={t.importView.lossTitle} confirmLabel={t.importView.lossConfirm} onCancel={() => setAtRisk(null)} onConfirm={() => void use(atRisk.text, atRisk.losses)}>
          <p>{t.importView.lossBody}</p>
          <ul>{atRisk.losses.map((loss) => <li key={loss}>{loss}</li>)}</ul>
        </ConfirmDialog>
      )}
    </>
  );
}
