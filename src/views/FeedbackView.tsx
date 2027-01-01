import { useState, type FormEvent } from 'react';
import { savedAssistant } from '../assistant/Handoff';
import { Glyph, PageHeader } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { MAX_MESSAGE, type Feedback } from '../utils/feedback';
import { collectData, sendFeedback } from '../utils/feedbackSend';
import { recentErrors } from '../utils/recentErrors';

const KINDS: Feedback['kind'][] = ['bug', 'opinion', 'idea'];

export function FeedbackView({ from }: { from?: string }) {
  const { lang, t } = useI18n();
  const { courses, engine, isSample } = useCourseCatalog();
  const [kind, setKind] = useState<Feedback['kind']>('bug');
  const [message, setMessage] = useState('');
  const [attach, setAttach] = useState(false);
  const [status, setStatus] = useState<'writing' | 'sending' | 'sent' | 'busy' | 'failed'>('writing');

  const data = collectData({
    version: __TIWI_VERSION__,
    desktop: !!window.atelierInstaller,
    agent: navigator.userAgent,
    lang,
    from,
    assistant: engine.present ? engine.assistant : (savedAssistant() ?? undefined),
    // The sample is not the student's
    courses: isSample ? 0 : courses.length,
    projects: 0,
    errors: recentErrors(),
  });
  const x = t.feedback;
  const shown = [
    `Tiwi ${data.version} · ${x.platforms[data.platform]} · ${data.os} · ${data.lang}`,
    fmt(x.screen, { value: x.screens[data.screen] }),
    fmt(x.assistant, { value: x.assistants[data.assistant] }),
    fmt(x.counts, { courses: data.courses, projects: data.projects }),
    fmt(x.errors, { value: data.errors.join(', ') || '—' }),
  ];

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    setStatus(await sendFeedback({ kind, message: message.trim(), ...(attach ? { data } : {}) }));
  };

  if (status === 'sent')
    return (
      <>
        <PageHeader title={x.title} />
        <p role="status">{x.sent}</p>
        <div>
          <a className="kb-link kb-tap" href="#/profile">
            <Glyph name="back" />
            <span>{x.back}</span>
          </a>
        </div>
      </>
    );

  return (
    <>
      <PageHeader title={x.title} />
      <form className="kb-stack" onSubmit={(e) => void send(e)}>
        <label className="kb-stack kb-tight">
          {x.about}
          <select className="tiwi-input" value={kind} onChange={(e) => setKind(e.target.value as Feedback['kind'])}>
            {KINDS.map((k) => <option key={k} value={k}>{x.kinds[k]}</option>)}
          </select>
        </label>
        <label className="kb-stack kb-tight">
          {x.message}
          <textarea className="tiwi-input kb-textarea" rows={6} required maxLength={MAX_MESSAGE} placeholder={x.placeholder} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <p className="kb-caption">{x.noName}</p>
        <label className="kb-row kb-tight">
          <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
          {x.attach}
        </label>
        <details className="tiwi-disclosure">
          <summary>{x.see}</summary>
          <div className="kb-stack kb-tight kb-caption">{shown.map((line) => <span key={line}>{line}</span>)}</div>
        </details>
        {(status === 'busy' || status === 'failed') && <p className="tiwi-error" role="alert">{x[status]}</p>}
        <div className="kb-row">
          <button type="submit" className="tiwi-btn tiwi-btn-primary" disabled={status === 'sending' || !message.trim()}>{status === 'sending' ? x.sending : x.send}</button>
          <a className="kb-link kb-tap" href="#/profile">{t.common.cancel}</a>
        </div>
        <p className="kb-caption">{x.noReply}</p>
      </form>
    </>
  );
}
