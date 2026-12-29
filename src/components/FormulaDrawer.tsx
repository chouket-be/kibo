import { useEffect } from 'react';
import { fmt, useI18n } from '../i18n';
import { CourseMeta } from '../types/course';
import { Glyph } from './Kibo';
import { RichContent } from './RichContent';

interface FormulaDrawerProps {
  open: boolean;
  course: CourseMeta | null | undefined;
  onClose: () => void;
}

export function FormulaDrawer({ open, course, onClose }: FormulaDrawerProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !course?.formulaSheetMarkdown) return null;

  return (
    <>
      <div className="kb-scrim" onClick={onClose} />
      <aside className="kibo-drawer kb-drawer-right" role="dialog" aria-modal="true" aria-label={fmt(t.formulaDrawer.dialogAria, { code: course.code })}>
        <div className="kb-stack">
          <div className="kb-row kb-split kb-nowrap">
            <div className="kb-stack kb-tight">
              <strong>{fmt(t.formulaDrawer.title, { code: course.code })}</strong>
              <span className="kb-caption">{t.formulaDrawer.hint}</span>
            </div>
            <button type="button" className="kibo-btn" onClick={onClose} aria-label={t.formulaDrawer.closeAria}>
              <Glyph name="close" />
              <span>{t.common.close}</span>
            </button>
          </div>
          <div className="kibo-sheet">
            <RichContent markdown={course.formulaSheetMarkdown} />
          </div>
        </div>
      </aside>
    </>
  );
}
