import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  /** `Cancel` when absent. */
  cancelLabel?: string;
  /** Two full-width choices, cancel first and most visible: for when confirming is what the student may regret. */
  stacked?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}

/** Asks before something is lost. Cancelling has the focus, and Escape cancels. */
export function ConfirmDialog({ title, confirmLabel, cancelLabel, stacked, onConfirm, onCancel, children }: ConfirmDialogProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={`tiwi-dialog kb-confirm${stacked ? ' kb-confirm-stacked' : ''}`}
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        // Asked from inside another window: Escape leaves that one open
        e.stopPropagation();
        onCancel();
      }}
    >
      <h2 className="kb-heading" id="confirm-dialog-title">{title}</h2>
      {children}
      <div className="kb-row kb-confirm-actions">
        <button type="button" className={stacked ? 'tiwi-btn tiwi-btn-primary' : 'tiwi-btn'} onClick={onCancel}>
          {cancelLabel ?? t.common.cancel}
        </button>
        <button type="button" className={stacked ? 'kb-link kb-tap' : 'tiwi-btn tiwi-btn-primary'} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>,
    document.body
  );
}
