import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { ActivityGlyph } from './Kibo';

interface UndoToastProps {
  text: string;
  /** Resolves to false when an agent changed the courses meanwhile. */
  onUndo: (() => Promise<boolean>) | null;
  onClose: () => void;
}

/** Says what was removed and offers to restore it. Stays while the pointer or the keyboard is on it. */
export function UndoToast({ text, onUndo, onClose }: UndoToastProps) {
  const { t } = useI18n();
  const [held, setHeld] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (held) return;
    const id = window.setTimeout(onClose, 10_000);
    return () => window.clearTimeout(id);
  }, [held, failed, onClose]);
  return (
    <div
      className="kibo-toast kb-toast"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="kb-toast-text">{failed ? t.courseForm.notRestored : text}</span>
      {!failed && onUndo && (
        <button type="button" className="kb-link kb-tap" onClick={() => void onUndo().then((done) => (done ? onClose() : setFailed(true)))}>
          <ActivityGlyph name="reset" />
          <span>{t.sidebar.undoProgress}</span>
        </button>
      )}
    </div>
  );
}
