import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Glyph } from '../components/Tiwi';
import { useI18n } from '../i18n';
import { post } from './api';
import { engineChanged } from './client';
import type { Preparing } from './setup';
import { useAction } from './useAction';
import { Estimate } from './Usage';
import { usePoll } from './usePoll';

interface Props {
  label: string;
  body: string;
  kind: 'summary' | 'chapter';
  disabled?: boolean;
  onConfirm: () => void;
}

/** Asks for something written to be written again, after saying what it takes. */
export function Regenerate({ label, body, kind, disabled, onConfirm }: Props) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className="kb-link kb-tap" disabled={disabled} onClick={() => setAsking(true)}>
        <Glyph name="refresh" />
        <span>{label}</span>
      </button>
      {asking && (
        <ConfirmDialog
          title={`${label} ?`}
          confirmLabel={t.usage.regenerate}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          <p>{body}</p>
          <Estimate kind={kind} />
        </ConfirmDialog>
      )}
    </>
  );
}

/** The sheet of one chapter of a course Tiwi prepared. */
export function RegenerateSheet({ courseId, chapterId }: { courseId: string; chapterId: string }) {
  const { t } = useI18n();
  const action = useAction();
  const [sent, setSent] = useState(false);
  /** Once the engine is done: why it failed, or '' when the sheet was written. */
  const [result, setResult] = useState<string | null>(null);
  return (
    <>
      <Regenerate
        label={t.usage.sheet}
        body={t.usage.sheetBody}
        kind="chapter"
        disabled={action.busy || sent}
        onConfirm={() => void action.run(async () => {
          setResult(null);
          await post('/api/regenerate', { courseId, chapterId });
          setSent(true);
          engineChanged();
        })}
      />
      {action.busy && <p className="kb-caption" role="status">{t.usage.rewriting}</p>}
      {sent && !action.busy && <Rewriting courseId={courseId} chapterId={chapterId} onDone={(failure) => { setSent(false); setResult(failure); engineChanged(); }} />}
      {result === '' && <p className="kb-caption" role="status">{t.usage.rewritten}</p>}
      {(action.error || result) && <div className="tiwi-error" role="alert">{action.error || result}</div>}
    </>
  );
}

/** Says the sheet is being written for as long as the engine writes. */
function Rewriting({ courseId, chapterId, onDone }: { courseId: string; chapterId: string; onDone: (failure: string) => void }) {
  const { t } = useI18n();
  const [prepare] = usePoll<Preparing>('/api/prepare', 3000);
  const done = !!prepare && !prepare.running;
  useEffect(() => {
    if (done) onDone(prepare.errors.find((e) => e.courseId === courseId && e.chapterId === chapterId)?.message ?? '');
  }, [done]);
  return <p className="kb-caption" role="status">{t.usage.rewriting}</p>;
}
