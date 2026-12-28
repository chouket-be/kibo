import { useEffect } from 'react';
import { X } from 'lucide-react';
import { CourseMeta } from '../types/course';
import { RichContent } from './RichContent';

interface FormulaDrawerProps {
  open: boolean;
  course: CourseMeta | null;
  onClose: () => void;
}

export function FormulaDrawer({ open, course, onClose }: FormulaDrawerProps) {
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
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`${course.code} formula sheet`}>
        <div className="drawer-head">
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>{course.code} Formula Sheet</div>
            <div className="muted mono" style={{ fontSize: '0.72rem' }}>
              Press F or Esc to close
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close formula drawer">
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
