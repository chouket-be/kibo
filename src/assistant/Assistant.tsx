import { FormEvent, useEffect, useRef, useState } from 'react';
import { RichContent } from '../components/RichContent';
import { useI18n } from '../i18n';
import type { AssistantContext } from './context';

interface Message {
  who: 'me' | 'coach';
  text: string;
}

/** The conversation with the assistant, beside the screen. It knows what is shown. */
export function Assistant({ context, open, onClose }: { context: AssistantContext; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setMessages([...messages, { who: 'me', text }]);
    setDraft('');
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...context, message: text, history: messages }),
      });
      const body = (await res.json()) as { reply?: string; error?: string };
      if (!body.reply) throw new Error(body.error);
      setMessages((m) => [...m, { who: 'coach', text: body.reply! }]);
    } catch (err) {
      setError((err as Error).message);
      setDraft(text);
    }
    setBusy(false);
  };

  const note = context.mode === 'hints-only' ? t.assistant.hintsOnly : context.mode === 'recall' ? t.assistant.recall : context.mode === 'oral' ? t.assistant.oral : '';

  return (
    <aside className="kibo-assistant" aria-label={t.assistant.title} hidden={!open}>
      <div className="kb-row kb-split">
        <h2 className="kb-heading">{t.assistant.title}</h2>
        <button type="button" className="kb-link kb-tap" onClick={onClose}>
          {t.assistant.close}
        </button>
      </div>
      {note && <p className="kb-caption">{note}</p>}
      <div className="kb-messages" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className="kb-message" data-who={m.who}>
            <RichContent markdown={m.text} />
          </div>
        ))}
        {busy && <p className="kb-caption">{t.assistant.thinking}</p>}
        <div ref={end} />
      </div>
      {error && <div className="kibo-error" role="alert">{error}</div>}
      <form className="kb-row" onSubmit={send}>
        <input className="kibo-input kb-grow" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.assistant.placeholder} aria-label={t.assistant.placeholder} />
        <button type="submit" className="kibo-btn kibo-btn-primary" disabled={busy}>
          {t.assistant.send}
        </button>
      </form>
    </aside>
  );
}
