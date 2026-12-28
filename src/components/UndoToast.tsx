import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';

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
      className="undo-toast"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{failed ? t.courseForm.notRestored : text}</span>
      {!failed && onUndo && (
        <button type="button" onClick={() => void onUndo().then((done) => (done ? onClose() : setFailed(true)))}>
          {t.sidebar.undoProgress}
        </button>
      )}
    </div>
  );
}
