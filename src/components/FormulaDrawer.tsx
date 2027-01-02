import { useEffect, useRef } from 'react';
import { fmt, useI18n } from '../i18n';
import { CourseMeta } from '../types/course';
import { Glyph } from './Tiwi';
import { RichContent } from './RichContent';

interface FormulaDrawerProps {
  open: boolean;
  course: CourseMeta | null | undefined;
  onClose: () => void;
}

export function FormulaDrawer({ open, course, onClose }: FormulaDrawerProps) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = open && !!course?.formulaSheetMarkdown;
  // The browser's own modal: the focus stays inside, the page behind cannot be used, Escape closes
  useEffect(() => {
    if (shown && !dialog.current?.open) dialog.current?.showModal();
  }, [shown]);

  if (!shown) return null;

  return (
    <dialog
      ref={dialog}
      className="tiwi-drawer kb-drawer-right"
      aria-label={fmt(t.formulaDrawer.dialogAria, { code: course!.code })}
      onClose={onClose}
      onClick={(e) => {
        // The dimmed page around the drawer is the dialog's backdrop: left of it, or above the phone's bottom sheet
        const box = e.currentTarget.getBoundingClientRect();
        if (e.target === e.currentTarget && (e.clientX < box.left || e.clientY < box.top)) onClose();
      }}
    >
      <div className="kb-stack">
        <div className="kb-row kb-split kb-nowrap">
          <div className="kb-stack kb-tight">
            <strong>{fmt(t.formulaDrawer.title, { code: course!.code })}</strong>
            <span className="kb-caption">{t.formulaDrawer.hint}</span>
          </div>
          <button type="button" className="tiwi-btn" onClick={onClose} aria-label={t.formulaDrawer.closeAria}>
            <Glyph name="close" />
            <span>{t.common.close}</span>
          </button>
        </div>
        <div className="tiwi-sheet">
          <RichContent markdown={course!.formulaSheetMarkdown!} />
        </div>
      </div>
    </dialog>
  );
}
