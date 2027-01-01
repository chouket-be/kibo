import { useState } from 'react';
import { useI18n } from '../i18n';
import { Glyph } from './Tiwi';

/** Shares the address of the public page, and nothing about the student. */
export function ShareTiwi() {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `https://tiwi.chouket.be/${lang === 'en' ? 'en/' : ''}`;
    try {
      if (navigator.share) return await navigator.share({ title: 'Tiwi', url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Sharing closed by the student, or refused: nothing to say.
    }
  };
  return (
    <div>
      <button type="button" className="kb-link kb-tap" onClick={() => void share()}>
        <Glyph name="export" />
        <span>{t.share.action}</span>
      </button>
      <span role="status" className="kb-caption">{copied ? ` ${t.share.copied}` : ''}</span>
    </div>
  );
}
