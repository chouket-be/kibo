import { useState } from 'react';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { post } from './api';
import { useAction } from './useAction';
import { usePoll } from './usePoll';

interface Line { text: string; corrected: boolean; under: string }
interface Chapter { key: string; title: string; answers: number; lines: Line[] }
interface Learner { courses: { title: string; chapters: Chapter[] }[] }

/** What the assistant noted, one sentence per line, each one the student's to correct or forget. */
export function Knowledge() {
  const { t } = useI18n();
  const [learner, reread] = usePoll<Learner>('/api/learner', 10_000);
  const { engine } = useCourseCatalog();
  // Without an assistant nothing will ever be noted; what already was stays correctable
  if (!engine.connected && !learner?.courses.length) return null;
  return (
    <section className="kb-stack kb-tight">
      <h2 className="kb-heading">{t.profile.knows}</h2>
      {learner && !learner.courses.length && <p className="tiwi-empty">{t.profile.nothing}</p>}
      {learner?.courses.flatMap((course) =>
        course.chapters.map((ch) => (
          <div key={ch.key} className="tiwi-card kb-stack kb-tight">
            <strong>{course.title} · {ch.title}</strong>
            {ch.answers > 0 && <span className="kb-caption">{fmt(t.profile.after, { n: ch.answers })}</span>}
            {[...new Set(ch.lines.map((l) => l.under))].map((under) => (
              <div key={under} className="kb-stack kb-tight">
                {under && <span className="kb-caption">{under}</span>}
                {ch.lines.filter((l) => l.under === under).map((line) => <Sentence key={line.text} chapter={ch.key} line={line} onSaved={reread} />)}
              </div>
            ))}
          </div>
        ))
      )}
    </section>
  );
}

function Sentence({ chapter, line, onSaved }: { chapter: string; line: Line; onSaved: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState<string | null>(null);
  const action = useAction();
  const answer = (now: string | null) =>
    void action.run(async () => {
      await post('/api/learner/correct', { key: chapter, was: line.text, now });
      setText(null);
      onSaved();
    });

  return (
    <div className="kb-stack kb-tight">
      {text === null ? (
        <div className="kb-row kb-split">
          <span>
            {line.text}
            {line.corrected && <span className="kb-caption"> · {t.profile.saidByYou}</span>}
          </span>
          <button type="button" className="kb-link kb-tap" onClick={() => setText(line.text)} aria-label={`${t.profile.correct} : ${line.text}`}>{t.profile.correct}</button>
        </div>
      ) : (
        <form className="kb-row" onSubmit={(e) => { e.preventDefault(); answer(text); }}>
          <input className="tiwi-input kb-grow" required autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label={t.profile.correct} />
          <button type="submit" className="tiwi-btn tiwi-btn-primary" disabled={action.busy}>{t.common.save}</button>
          <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => answer(null)}>{t.profile.forget}</button>
          <button type="button" className="kb-link kb-tap" onClick={() => setText(null)}>{t.common.cancel}</button>
        </form>
      )}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </div>
  );
}
