import { ReportError } from '../engine/ReportError';
import { useI18n } from '../i18n';
import { hiddenKey, type ItemKind } from '../store/hidden';
import { useStudyStore } from '../store/useStudyStore';

interface Item {
  courseId: string;
  chapterId: string;
  id: string;
  kind: ItemKind;
  onHidden?: () => void;
}

export function NotUseful({ courseId, chapterId, id, kind, onHidden }: Item) {
  const { t } = useI18n();
  const { hideItem } = useStudyStore();
  return (
    <button type="button" className="kb-link kb-tap" onClick={() => { hideItem(hiddenKey(courseId, chapterId, id, kind)); onHidden?.(); }}>
      {t.setAside.notUseful}
    </button>
  );
}

/** Under a card or a question: set it aside, or have it checked. */
export function ItemActions(item: Item) {
  return (
    <div className="kb-row">
      <NotUseful {...item} />
      <ReportError courseId={item.courseId} chapterId={item.chapterId} id={item.id} kind={item.kind} />
    </div>
  );
}
