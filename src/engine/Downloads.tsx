import { fmt, useI18n } from '../i18n';
import { post } from './api';
import { needsSignIn, type Scan } from './scan';
import { useAction } from './useAction';
import { usePoll } from './usePoll';

/** The download of documents from a site, with what only the student can do. Silent when nothing runs. */
export function Downloads({ courseId }: { courseId?: string }) {
  const { t } = useI18n();
  const [scan, rescan] = usePoll<Scan>('/api/scan', 2000);
  const action = useAction();
  const step = (job: () => Promise<unknown>) => void action.run(async () => { await job(); rescan(); });
  const mine = scan?.courses.filter((c) => !courseId || c.courseId === courseId) ?? [];
  if (!mine.length) return null;
  const fetched = mine.reduce((a, c) => a + c.added.length, 0);
  const failed = mine.find((c) => c.error)?.error ?? (scan?.stage === 'error' ? scan.error : '');

  return (
    <div className="kb-stack kb-tight">
      {scan && needsSignIn(scan) && (
        <>
          <p>{t.setup.signIn}</p>
          <div>
            <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={action.busy} onClick={() => step(() => post('/api/scan/start', {}))}>{t.setup.signedIn}</button>
          </div>
        </>
      )}
      {scan?.stage === 'scanning' && <p className="kb-caption" role="status">{scan.doing}</p>}
      {scan?.gestures?.map((g) => (
        <div key={g.site} className="kb-stack kb-tight">
          <span>{g.site} · {g.need === 'access' ? t.setup.askAccess : t.setup.signIn}</span>
          <div className="kb-row">
            {(['open', 'done', 'skip'] as const).map((a) => (
              <button key={a} type="button" className="tiwi-btn" disabled={action.busy} onClick={() => step(() => post('/api/scan/gesture', { site: g.site, action: a }))}>
                {t.setup.gesture[a]}
              </button>
            ))}
          </div>
        </div>
      ))}
      {scan?.stage === 'done' && <p>{fmt(t.setup.fetched, { n: fetched })}</p>}
      {(action.error || failed) && <div className="tiwi-error" role="alert">{action.error || failed}</div>}
    </div>
  );
}
