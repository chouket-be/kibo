import { useState } from 'react';
import { AssistantChoice, ASSISTANTS, savedAssistant, sendTo } from '../assistant/Handoff';
import { Glyph } from '../components/Tiwi';
import { fmt, useI18n } from '../i18n';
import type { Chapter } from '../types/course';
import { talkMessage } from '../utils/assistantMessages';

/** A question or an oral on the chapter, in the student's assistant: the message holds the chapter. */
export function TalkAbout({ chapter }: { chapter: Chapter }) {
  const { lang, t } = useI18n();
  const [assistant, setAssistant] = useState(savedAssistant);
  const [notice, setNotice] = useState('');
  const send = (kind: 'ask' | 'oral') => {
    if (!assistant) return;
    sendTo(assistant, talkMessage(chapter, kind, lang)).then(
      () => setNotice(fmt(t.web.copied, { name: ASSISTANTS[assistant].name })),
      () => setNotice(t.web.copyFailed)
    );
  };
  return (
    <details className="tiwi-disclosure">
      <summary>
        <span className="kb-row">
          <Glyph name="assistant" />
          <span>{t.web.talk}</span>
        </span>
      </summary>
      <div className="kb-stack kb-tight">
        <AssistantChoice chosen={assistant} onChoose={setAssistant} />
        {assistant && (
          <div className="kb-row">
            <button type="button" className="tiwi-btn" onClick={() => send('ask')}>
              <Glyph name="assistant" />
              <span>{t.web.askQuestion}</span>
            </button>
            <button type="button" className="tiwi-btn" onClick={() => send('oral')}>
              <Glyph name="assistant" />
              <span>{t.web.oral}</span>
            </button>
          </div>
        )}
        <span role="status" className="kb-caption">{notice}</span>
      </div>
    </details>
  );
}
