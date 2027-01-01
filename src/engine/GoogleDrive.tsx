import { ServiceLogo } from '../components/ServiceLogo';
import { useI18n } from '../i18n';
import { post } from './api';
import { useAction } from './useAction';

/** Google Drive on Linux, through rclone. Null elsewhere. */
export interface Google { installed: boolean; connected: boolean; running: string | null; url: string | null; error: string | null }

export function GoogleDrive({ google, onAsked }: { google: Google; onAsked: () => void }) {
  const { t } = useI18n();
  const action = useAction();
  if (!google.installed) return <a className="kb-link kb-tap" href="https://rclone.org/install/" target="_blank" rel="noreferrer">{t.links.getRclone}</a>;
  return (
    <div className="kb-stack kb-tight">
      <div className="kb-row">
        <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void action.run(async () => { await post('/api/drive/google', {}); onAsked(); })}>
          <ServiceLogo name="drive" />
          <span>Google Drive</span>
        </button>
        {/* The browser usually opens by itself */}
        {google.running && google.url && <a className="kb-link kb-tap" href={google.url} target="_blank" rel="noreferrer">{t.links.allow}</a>}
      </div>
      {(action.error || google.error) && <div className="tiwi-error" role="alert">{action.error || google.error}</div>}
    </div>
  );
}
