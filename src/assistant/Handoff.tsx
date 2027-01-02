import { useState } from 'react';
import { Glyph, StatusIcon } from '../components/Tiwi';
import { ServiceLogo } from '../components/ServiceLogo';
import { useI18n } from '../i18n';
import { assistantUrl } from '../utils/assistantUrl';
import { importDiagnosticMessage, PASTED_REQUEST, type ImportDiagnostics } from '../utils/importValidation';
import { looksScanned, pdfText, withDocuments } from '../utils/pdfText';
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

/** Copies the message and opens the assistant. Not awaited: the new tab must open within the same click. */
export function sendTo(id: AssistantId, message: string): Promise<void> {
  const copied = navigator.clipboard.writeText(message);
  window.open(assistantUrl(ASSISTANTS[id].url, id, message), '_blank', 'noopener');
  return copied;
}

export function AssistantChoice({ chosen, onChoose }: { chosen: AssistantId | null; onChoose: (id: AssistantId) => void }) {
  return (
    <div className="kb-row">
      {(Object.keys(ASSISTANTS) as AssistantId[]).map((id) => (
        <button key={id} type="button" className="tiwi-btn" aria-pressed={chosen === id} onClick={() => { keepAssistant(id); onChoose(id); }}>
          <ServiceLogo name={id} />
          <span>{ASSISTANTS[id].name}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The exchange with the student's own assistant: Tiwi copies the message and opens it, the student brings the
 * answer back. `onAnswer` returns what is wrong with the answer, or nothing when it is taken.
 */
export function Handoff({ message, documents, onAnswer }: { message: string; documents?: boolean; onAnswer: (raw: string) => Promise<ImportDiagnostics | null> }) {
  const { lang, t } = useI18n();
  const [assistant, setAssistant] = useState(savedAssistant);
  const [asked, setAsked] = useState(false);
  const [text, setText] = useState('');
  const [byHand, setByHand] = useState<string | null>(null);
  const [failure, setFailure] = useState<ImportDiagnostics | null>(null);
  const [files, setFiles] = useState<{ name: string; text: string }[]>([]);
  const [reading, setReading] = useState(false);
  const [attach, setAttach] = useState<string[]>([]);

  if (!assistant) {
    return (
      <div className="kb-stack kb-tight">
        <p>{t.web.chooseFirst}</p>
        <AssistantChoice chosen={null} onChoose={setAssistant} />
      </div>
    );
  }
  const say = (content: string) => content.replace('{name}', ASSISTANTS[assistant].name);
  const copy = (content: string) => {
    sendTo(assistant, content).then(() => setByHand(null), () => setByHand(content));
    setAsked(true);
  };
  const read = async (chosen: File[]) => {
    setReading(true);
    const found: { name: string; text: string }[] = [];
    const scanned: string[] = [];
    for (const file of chosen) {
      const content = await pdfText(file).catch(() => '');
      if (looksScanned(content)) scanned.push(file.name);
      else found.push({ name: file.name, text: content });
    }
    setFiles(found);
    setAttach(scanned);
    setReading(false);
  };
  const take = async (raw: string) => {
    if (!raw.trim()) return;
    setFailure(await onAnswer(raw));
  };
  const paste = async () => {
    try {
      const raw = await navigator.clipboard.readText();
      if (raw.trim()) setText(raw);
      await take(raw);
    } catch {
      // Reading the clipboard refused: the field below takes the answer.
    }
  };

  return (
    <div className="kb-stack">
      <p>{say(t.web.handoffHow)}</p>
      {documents && (
        <label className="tiwi-field">
          <span className="tiwi-label">{t.web.documents}</span>
          <input className="tiwi-input" type="file" accept="application/pdf,.pdf" multiple onChange={(e) => void read([...(e.target.files ?? [])])} />
        </label>
      )}
      {reading && <p className="kb-caption" role="status">{t.web.reading}</p>}
      {!reading && files.length > 0 && <p className="kb-caption" role="status">{t.web.joined} {files.map((f) => f.name).join(', ')}</p>}
      {attach.length > 0 && (
        <p className="tiwi-callout tiwi-tip">
          <StatusIcon name="tip" />
          <span>{say(t.web.scanned)} {attach.join(', ')}</span>
        </p>
      )}
      <div>
        <button type="button" className={asked ? 'tiwi-btn' : 'tiwi-btn tiwi-btn-primary'} disabled={reading} onClick={() => copy(withDocuments(message, files, lang))}>
          <ServiceLogo name={assistant} />
          <span>{say(t.web.ask)}</span>
        </button>
      </div>
      {byHand !== null && (
        <label className="tiwi-field">
          <span className="tiwi-label">{t.web.copyByHand}</span>
          <textarea className="tiwi-input kb-paste" readOnly rows={4} value={byHand} onFocus={(e) => e.target.select()} />
        </label>
      )}
      {asked && (
        <>
          <div>
            <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => void paste()}>
              <Glyph name="import" />
              <span>{t.web.paste}</span>
            </button>
          </div>
          <textarea
            className="tiwi-input kb-paste"
            rows={3}
            value={text}
            aria-label={t.web.pasteHere}
            placeholder={t.web.pasteHere}
            onChange={(e) => { setText(e.target.value); setFailure(null); }}
            onPaste={(e) => {
              const raw = e.clipboardData.getData('text');
              e.preventDefault();
              setText(raw);
              void take(raw);
            }}
          />
          {text.trim() && (
            <div>
              <button type="button" className="tiwi-btn" onClick={() => void take(text)}>{t.web.read}</button>
            </div>
          )}
        </>
      )}
      {failure && (
        <div className="tiwi-error" role="alert">
          <p>{importDiagnosticMessage(failure, t) ?? say(t.web.unreadable)}</p>
          {!failure.errors.includes(PASTED_REQUEST) && (
            <>
              <p>{t.web.retryAnswer}</p>
              <button type="button" className="tiwi-btn" onClick={() => copy(repairMessage(failure.errors, lang))}>
                <Glyph name="refresh" />
                <span>{t.web.repair}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
