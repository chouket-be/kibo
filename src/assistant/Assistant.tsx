import { FormEvent, useEffect, useRef, useState } from 'react';
import { Glyph } from '../components/Kibo';
import { RichContent } from '../components/RichContent';
import { post, speak } from '../engine/api';
import { Mic } from '../engine/Mic';
import { useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import type { AssistantContext } from './context';

interface Message {
  who: 'me' | 'coach';
  text: string;
}

/** The conversation with the assistant, beside the screen. It knows what is shown. */
export function Assistant({ context, open, onClose }: { context: AssistantContext; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { engine, getCourse, getChapter } = useCourseCatalog();
  const [aloud, setAloud] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);

  const send = async (said: string) => {
    const text = said.trim();
    if (!text) return;
    // Dictated while an answer is awaited: it waits in the box
    if (busy) return setDraft((now) => (now ? `${now} ${text}` : text));
    setMessages([...messages, { who: 'me', text }]);
    setDraft('');
    setBusy(true);
    setError('');
    try {
      const { own, ...shown } = context;
      const sent = own && shown.ref ? { course: getCourse(shown.ref.courseId), chapter: getChapter(shown.ref.courseId, shown.ref.chapterId) } : {};
      const { reply } = await post<{ reply: string }>('/api/chat', { ...shown, ...sent, message: text, history: messages });
      setMessages((m) => [...m, { who: 'coach', text: reply }]);
      if (aloud) speak(reply).catch((err: Error) => setError(err.message));
    } catch (err) {
      setError((err as Error).message);
      // Never said as far as the conversation goes: it goes back to the box
      setMessages(messages);
      setDraft((now) => (now ? `${text} ${now}` : text));
    }
    setBusy(false);
  };

  const note = context.mode === 'hints-only' ? t.assistant.hintsOnly : context.mode === 'recall' ? t.assistant.recall : context.mode === 'oral' ? t.assistant.oral : '';

  return (
    <aside className="kibo-assistant" aria-label={t.assistant.title} hidden={!open}>
      <div className="kb-row kb-split">
        <h2 className="kb-heading kb-row">
          <Glyph name="assistant" />
          <span>{t.assistant.title}</span>
        </h2>
        <button type="button" className="kb-link kb-tap" onClick={onClose}>
          <Glyph name="close" />
          <span>{t.assistant.close}</span>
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
      {engine.voice && (
        <label className="kb-row kb-caption">
          <input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} /> {t.assistant.aloud}
        </label>
      )}
      <form
        className="kb-row"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <input className="kibo-input kb-grow" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.assistant.placeholder} aria-label={t.assistant.placeholder} />
        <button type="submit" className="kibo-btn kibo-btn-primary" disabled={busy}>
          {t.assistant.send}
        </button>
        {engine.voice && open && <Mic onText={(text) => void send(text)} onError={setError} />}
      </form>
    </aside>
  );
}
