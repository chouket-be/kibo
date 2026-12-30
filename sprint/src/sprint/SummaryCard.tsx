import { getChapter } from '../data';
import { useVoice } from './Inputs';
import type { Ref } from './api';
import { Listen } from './Listen';
import { Summary } from './Study';

/** The synthesis over the page. It stays loaded when closed, so it reopens at the same line. */
export function SummaryCard({ target, open, onClose, onDone, onTheory }: {
  target: Ref; open: boolean; onClose: () => void; onDone: () => void; onTheory: () => void;
}) {
  const voice = useVoice();
  return (
    <div className={`summary-scrim ${open ? '' : 'closed'}`} onClick={onClose}>
      <div className="summary-card" role="dialog" aria-label="Résumé" data-course={target.courseId} onClick={(e) => e.stopPropagation()}>
        <div className="summary-head">
          <h2>{getChapter(target.courseId, target.chapterId)!.title}</h2>
          <button type="button" className="link" onClick={onClose} aria-label="Fermer le résumé">✕</button>
        </div>
        <div className="summary-body">
          {voice && <Listen target={target} />}
          <Summary target={target} />
          <div className="row">
            <button type="button" className="btn" onClick={onDone}>Lu</button>
            <button type="button" className="link" onClick={onTheory}>Théorie complète</button>
          </div>
        </div>
      </div>
    </div>
  );
}
