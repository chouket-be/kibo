import { useState } from 'react';
import { AssistantChoice, ASSISTANTS, savedAssistant, sendTo } from '../assistant/Handoff';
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
    <details className="kibo-disclosure">
      <summary>{t.web.talk}</summary>
      <div className="kb-stack kb-tight">
        <AssistantChoice chosen={assistant} onChoose={setAssistant} />
        {assistant && (
          <div className="kb-row">
            <button type="button" className="kibo-btn" onClick={() => send('ask')}>{t.web.askQuestion}</button>
            <button type="button" className="kibo-btn" onClick={() => send('oral')}>{t.web.oral}</button>
          </div>
        )}
        <span role="status" className="kb-caption">{notice}</span>
      </div>
    </details>
  );
}
