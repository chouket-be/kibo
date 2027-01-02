import { useI18n } from '../i18n';
import { post } from './api';
import { useAction } from './useAction';
import { usePoll } from './usePoll';

/** Whether the course pages are read again when the app opens. The buttons to update stay either way. */
export function WebCheck() {
  const { t } = useI18n();
  const [app, reread] = usePoll<{ settings: { webCheck?: boolean } }>('/api/app', 10_000);
  const action = useAction();
  return (
    <div className="kb-stack kb-tight">
      <label className="tiwi-checkbox">
        <input
          type="checkbox"
          aria-describedby="web-check-why"
          disabled={!app || action.busy}
          checked={app?.settings.webCheck !== false}
          onChange={(e) => void action.run(async () => { await post('/api/settings', { webCheck: e.target.checked }); reread(); })}
        />
        {t.update.atLaunch}
      </label>
      <span id="web-check-why" className="kb-caption">{t.update.atLaunchWhy}</span>
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </div>
  );
}
