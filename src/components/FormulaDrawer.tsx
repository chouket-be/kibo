import { useEffect } from 'react';
import { X } from 'lucide-react';
import { fmt, useI18n } from '../i18n';
import { CourseMeta } from '../types/course';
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
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={fmt(t.formulaDrawer.dialogAria, { code: course.code })}>
        <div className="drawer-head">
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>{fmt(t.formulaDrawer.title, { code: course.code })}</div>
            <div className="muted mono" style={{ fontSize: '0.72rem' }}>
              {t.formulaDrawer.hint}
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.formulaDrawer.closeAria}>
            <X size={18} />
          </button>
        </div>
        <div className="drawer-body">
          <RichContent markdown={course.formulaSheetMarkdown} />
        </div>
      </aside>
    </>
  );
}
