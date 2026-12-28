import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  /** `Cancel` when absent. */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}

/** Asks before something is lost. Cancelling has the focus, and Escape cancels. */
export function ConfirmDialog({ title, confirmLabel, cancelLabel, onConfirm, onCancel, children }: ConfirmDialogProps) {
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
      className="kibo-dialog kb-confirm"
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 className="kb-heading" id="confirm-dialog-title">{title}</h2>
      {children}
      <div className="kb-row kb-confirm-actions">
        <button type="button" className="kibo-btn" onClick={onCancel}>
          {cancelLabel ?? t.common.cancel}
        </button>
        <button type="button" className="kibo-btn kibo-btn-primary" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>,
    document.body
  );
}
