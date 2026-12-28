import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useI18n } from '../i18n';

/** Copies validation errors as a ready prompt for the student's agent. */
export function CopyErrorsButton({ errors }: { errors: string[] }) {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'copied' | 'blocked'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${t.importView.errPromptPrefix}${errors.join('\n')}`);
      setState('copied');
      window.setTimeout(() => setState('idle'), 1800);
    } catch {
      setState('blocked');
    }
  };
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copy()}>
        {state === 'copied' ? <Check size={14} /> : <Copy size={14} />}
        <span>{state === 'copied' ? t.importView.copiedErrors : t.importView.copyErrors}</span>
      </button>
      {state === 'blocked' && <p role="alert">{t.importView.clipboardError}</p>}
    </>
  );
}
