import { useState } from 'react';
import { useI18n } from '../i18n';
import { repairMessage } from '../utils/setupMessage';

export const ASSISTANTS = {
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
} as const;
export type AssistantId = keyof typeof ASSISTANTS;

const KEY = 'kibo:assistant';
export function savedAssistant(): AssistantId | null {
  const id = localStorage.getItem(KEY);
  return id && id in ASSISTANTS ? (id as AssistantId) : null;
}
export function keepAssistant(id: AssistantId | null): void {
  localStorage.setItem(KEY, id ?? 'none');
}

/**
 * The exchange with the student's own assistant: Kibo copies the message and opens it, the student brings the
 * answer back. `onAnswer` returns what is wrong with the answer, or nothing when it is taken.
 */
export function Handoff({ assistant, message, onAnswer }: { assistant: AssistantId; message: string; onAnswer: (raw: string) => Promise<string[] | null> }) {
  const { lang, t } = useI18n();
  const { name, url } = ASSISTANTS[assistant];
  const [asked, setAsked] = useState(false);
  const [text, setText] = useState('');
  const [byHand, setByHand] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);

  const say = (content: string) => (content.replace('{name}', name));
  const copy = (content: string) => {
    // Not awaited: the new tab must open within the same click.
    navigator.clipboard.writeText(content).then(() => setByHand(null), () => setByHand(content));
    window.open(url, '_blank', 'noopener');
    setAsked(true);
  };
  const take = async (raw: string) => {
    if (!raw.trim()) return;
    setErrors(await onAnswer(raw));
  };
  const paste = async () => {
    try {
      await take(await navigator.clipboard.readText());
    } catch {
      // Reading the clipboard refused: the field below takes the answer.
    }
  };

  return (
    <div className="kb-stack">
      <p>{say(t.web.handoffHow)}</p>
      <div>
        <button type="button" className={asked ? 'kibo-btn' : 'kibo-btn kibo-btn-primary'} onClick={() => copy(message)}>{say(t.web.ask)}</button>
      </div>
      {byHand !== null && (
        <label className="kibo-field">
          <span className="kibo-label">{t.web.copyByHand}</span>
          <textarea className="kibo-input kb-paste" readOnly rows={4} value={byHand} onFocus={(e) => e.target.select()} />
        </label>
      )}
      {asked && (
        <>
          <div>
            <button type="button" className="kibo-btn kibo-btn-primary" onClick={() => void paste()}>{t.web.paste}</button>
          </div>
          <textarea
            className="kibo-input kb-paste"
            rows={3}
            value={text}
            aria-label={t.web.pasteHere}
            placeholder={t.web.pasteHere}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const raw = e.clipboardData.getData('text');
              e.preventDefault();
              setText(raw);
              void take(raw);
            }}
          />
          {text.trim() && (
            <div>
              <button type="button" className="kibo-btn" onClick={() => void take(text)}>{t.web.read}</button>
            </div>
          )}
        </>
      )}
      {errors && (
        <div className="kibo-error" role="alert">
          <p>{say(t.web.unreadable)}</p>
          <button type="button" className="kibo-btn" onClick={() => copy(repairMessage(errors, lang))}>{t.web.repair}</button>
        </div>
      )}
    </div>
  );
}
