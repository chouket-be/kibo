import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Glyph } from '../components/Tiwi';
import { cloudLogoFor, ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { Agent } from './Agent';
import { get, post } from './api';
import { engineChanged } from './client';
import { type Google, GoogleDrive } from './GoogleDrive';
import { useAction } from './useAction';
import { usePoll } from './usePoll';
import { useSendCopy } from './windowCopy';

/** What the desktop app is linked to: the assistant, the Drive, the voice. */
export function Connections() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <details className="tiwi-disclosure" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t.links.title}</summary>
      {/* Nothing is asked of the engine while folded */}
      {open && (
        <div className="kb-stack">
          <Agent />
          <Quota />
          <Drive />
          <Notion />
          <Voice />
          <Help />
        </div>
      )}
    </details>
  );
}

function Quota() {
  const { t } = useI18n();
  const [q] = usePoll<{ window: number | null; week: number | null }>('/api/quota', 60_000);
  if (!q || q.window === null) return null;
  return <p className="kb-caption">{fmt(t.links.quota, { window: q.window })}{q.week !== null && ` · ${fmt(t.links.week, { week: q.week })}`}</p>;
}

function Drive() {
  const { t } = useI18n();
  const [drive, reread] = usePoll<{ detected: string | null; connected: string | null; os: string; clouds: { name: string; path: string }[]; google: Google | null }>('/api/drive', 3000);
  const [folder, setFolder] = useState('');
  const [other, setOther] = useState(false);
  const [saved, setSaved] = useState(false);
  const action = useAction();
  const { send: sendCopy, held } = useSendCopy();
  const send = (path: string, body: unknown) => void action.run(async () => { await post(path, body); reread(); });
  if (!drive) return null;
  const none = !drive.detected && !drive.clouds.length;
  return (
    <section className="kb-stack kb-tight">
      <h3 className="kb-heading">{t.links.backup}</h3>
      {drive.connected ? (
        <>
          <p>{drive.google?.connected ? 'Google Drive' : drive.connected}</p>
          <div className="kb-row">
            <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void action.run(async () => {
              setSaved(false);
              // Nothing of this window would be sent: never said to be saved
              if (held === 'offered' || held === 'checking') throw new Error(held === 'offered' ? t.links.copyFirst : t.links.copyChecking);
              await sendCopy();
              await post('/api/drive/export', {});
              setSaved(true);
            })}>
              <Glyph name="upload" />
              <span>{t.links.save}</span>
            </button>
            <button type="button" className="kb-link kb-tap" onClick={() => send('/api/settings', { drive: false })}>{t.links.disconnect}</button>
            {saved && <span className="kb-caption" role="status">{t.links.saved}</span>}
          </div>
        </>
      ) : (
        <>
          <p className="kb-caption">{t.links.backupNote}</p>
          {!none && (
            <div className="kb-row">
              {drive.detected && (
                <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => send('/api/settings', { drive: true })}>
                  <ServiceLogo name="drive" />
                  <span>Google Drive</span>
                </button>
              )}
              {drive.clouds.map((c) => {
                const logo = cloudLogoFor(c.name);
                return (
                  <button key={c.path} type="button" className="tiwi-btn" disabled={action.busy} onClick={() => send('/api/settings', { folder: c.path })}>
                    {logo && <ServiceLogo name={logo} />}
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>
          )}
          {drive.google && <GoogleDrive google={drive.google} onAsked={reread} />}
          {none && drive.os !== 'linux' && (
            <a className="kb-link kb-tap" href="https://www.google.com/drive/download/" target="_blank" rel="noreferrer">
              <ServiceLogo name="drive" />
              <span>{t.links.getDrive}</span>
            </a>
          )}
          {other ? (
            <form className="kb-row" onSubmit={(e) => { e.preventDefault(); send('/api/settings', { folder: folder.trim() }); }}>
              <input className="tiwi-input kb-grow" required value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="~/GoogleDrive" aria-label={t.links.folder} />
              <button type="submit" className="tiwi-btn" disabled={action.busy}>{t.links.folder}</button>
            </form>
          ) : (
            <div>
              <button type="button" className="kb-link kb-tap" onClick={() => setOther(true)}>{t.links.otherFolder}</button>
            </div>
          )}
        </>
      )}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </section>
  );
}

function Notion() {
  const { t } = useI18n();
  const [status, reread] = usePoll<{ connected: boolean }>('/api/notion', 5000);
  const action = useAction();
  if (!status?.connected) return null;
  return (
    <section className="kb-stack kb-tight">
      <h3 className="kb-heading kb-row">
        <ServiceLogo name="notion" />
        <span>Notion</span>
      </h3>
      <p className="kb-caption">{t.links.notionOn}</p>
      <div>
        <button type="button" className="kb-link kb-tap" disabled={action.busy} onClick={() => void action.run(async () => { await post('/api/notion/disconnect', {}); reread(); })}>{t.links.disconnect}</button>
      </div>
    </section>
  );
}

/** Listening to chapters and dictating answers, with the student's own key. */
function Voice() {
  const { t } = useI18n();
  const [status, reread] = usePoll<{ voice: boolean }>('/api/status', 5000);
  const [key, setKey] = useState('');
  const [leaving, setLeaving] = useState(false);
  const action = useAction();
  const send = (path: string, body: unknown) => void action.run(async () => { await post(path, body); setKey(''); reread(); engineChanged(); });
  if (!status) return null;
  return (
    <section className="kb-stack kb-tight">
      <h3 className="kb-heading kb-row"><ServiceLogo name="elevenlabs" /> {t.links.voice}</h3>
      {status.voice ? (
        <div>
          <button type="button" className="kb-link kb-tap" onClick={() => setLeaving(true)}>{t.links.disconnect}</button>
        </div>
      ) : (
        <>
          <a className="kb-link kb-tap" href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">{t.links.getKey}</a>
          <form className="kb-row" onSubmit={(e) => { e.preventDefault(); send('/api/connectors/voice', { key: key.trim() }); }}>
            <input className="tiwi-input kb-grow" type="password" required value={key} onChange={(e) => setKey(e.target.value)} placeholder={t.links.key} aria-label={t.links.key} />
            <button type="submit" className="tiwi-btn" disabled={action.busy}>{t.links.connect}</button>
          </form>
        </>
      )}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
      {leaving && (
        <ConfirmDialog
          title={t.links.voiceLeave}
          confirmLabel={t.links.disconnect}
          onCancel={() => setLeaving(false)}
          onConfirm={() => { setLeaving(false); send('/api/connectors/voice/remove', {}); }}
        >
          <p>{t.links.voiceLeaveBody}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function Help() {
  const { t } = useI18n();
  const [done, setDone] = useState('');
  const action = useAction();
  return (
    <div className="kb-row">
      <button type="button" className="tiwi-btn" disabled={action.busy} onClick={() => void action.run(async () => { await post('/api/watch/check', {}); setDone(t.links.checking); })}>
        <Glyph name="refresh" />
        <span>{t.links.check}</span>
      </button>
      <button
        type="button"
        className="kb-link kb-tap"
        onClick={() => void action.run(async () => {
          const { text } = await get<{ text: string }>('/api/diagnostic');
          await navigator.clipboard.writeText(text);
          setDone(t.links.copied);
        })}
      >
        <Glyph name="copy" />
        <span>{t.links.diagnostic}</span>
      </button>
      {done && <span className="kb-caption" role="status">{done}</span>}
      {action.error && <div className="tiwi-error" role="alert">{action.error}</div>}
    </div>
  );
}
