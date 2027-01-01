import { type ReactNode, useState } from 'react';
import { fmt, useI18n } from '../i18n';
import { printAsPdf } from '../utils/printAsPdf';

/** One touch: the pages are made, then saved (computer) or handed to the print dialog (web). */
export function PdfButton({ name, label, className, icon, build }: {
  /** Proposed as the file name. */
  name: string;
  label: string;
  className: string;
  icon?: ReactNode;
  build: () => string | Promise<string>;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);

  const run = async () => {
    setBusy(true);
    setNote(null);
    try {
      if (await printAsPdf(name, await build())) setNote({ text: t.paper.saved, error: false });
    } catch (e) {
      setNote({ text: fmt(t.paper.failed, { error: (e as Error).message }), error: true });
    }
    setBusy(false);
  };

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => void run()}>
        {icon}
        {busy ? t.paper.preparing : label}
      </button>
      {note && <span className={note.error ? 'tiwi-error' : 'kb-caption'} role="status">{note.text}</span>}
    </>
  );
}
