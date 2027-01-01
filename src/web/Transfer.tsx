import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { readWorkspace } from '../store/catalog';
import { insertTransfer, useCourseCatalog } from '../store/courseStore';
import { readBackup } from '../store/profile';
import { useStudyStore } from '../store/useStudyStore';
import { downloadBackup, KIBO, stageProgress, TIWI, TRANSFER_LOCK } from '../store/webTransfer';

const messages = {
  fr: {
    ready: 'Ferme les autres onglets Kibo et Tiwi. Tes cours, ta progression et ton profil seront copiés dans un nouvel onglet. Kibo reste intact.',
    stale: 'Tes données ont changé. Recharge Kibo avant de transférer ou de sauvegarder.',
    waiting: 'Transfert en cours… Garde les deux onglets ouverts.',
    done: 'Copie vérifiée. Continue sur Tiwi. Les deux sites ne se synchronisent pas.',
    conflict: 'Tiwi contient déjà des données. Rien n’a été remplacé. Sauvegarde chaque version séparément depuis son profil.',
    busy: 'Ferme les autres onglets Tiwi puis réessaie depuis Kibo.',
    failed: 'Copie non confirmée. Vérifie Tiwi avant de restaurer le fichier JSON depuis Profil. Kibo reste intact.',
  },
  en: {
    ready: 'Close other Kibo and Tiwi tabs. Your courses, progress and profile will be copied to a new tab. Kibo stays intact.',
    stale: 'Your data changed. Reload Kibo before transferring or saving.',
    waiting: 'Transferring… Keep both tabs open.',
    done: 'Copy verified. Continue on Tiwi. The two sites do not sync.',
    conflict: 'Tiwi already contains data. Nothing was replaced. Save each version separately from its profile.',
    busy: 'Close other Tiwi tabs and try again from Kibo.',
    failed: 'Copy not confirmed. Check Tiwi before restoring the JSON file from Profile. Kibo is unchanged.',
  },
};
type Status = keyof typeof messages.en;
const timeout = 30_000;

export function TransferBanner() {
  const { lang } = useI18n();
  const { exportProgressJSON, state } = useStudyStore();
  const { termConfig } = useCourseCatalog();
  const [status, setStatus] = useState<Status>('ready');
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);

  function start() {
    if (localStorage.getItem(termConfig.storageKey) !== JSON.stringify(state)) return setStatus('stale');
    const popup = window.open(`${TIWI}/app/#from-kibo`, '_blank');
    if (!popup) return setStatus('failed');
    setStatus('waiting');
    const timer = window.setTimeout(() => finish('failed'), timeout);
    function stop() {
      window.clearTimeout(timer);
      window.removeEventListener('message', receive);
    }
    function finish(next: Status) {
      stop();
      setStatus(next);
    }
    let sent = false;
    function receive(event: MessageEvent) {
      if (event.origin !== TIWI || event.source !== popup) return;
      if (!sent && event.data === 'tiwi-ready') {
        sent = true;
        try {
          if (localStorage.getItem(termConfig.storageKey) !== JSON.stringify(state)) return finish('stale');
          popup!.postMessage({ backup: exportProgressJSON() }, TIWI);
        } catch {
          finish('failed');
        }
      } else if (sent && ['done', 'conflict', 'busy', 'failed'].includes(event.data)) {
        finish(event.data);
      }
    }
    cancel.current = stop;
    window.addEventListener('message', receive);
  }

  return <aside className="tiwi-offline">
    <strong>{lang === 'fr' ? 'Kibo devient Tiwi' : 'Kibo is now Tiwi'}</strong>
    <span role="status">{messages[lang][status]}</span>
    <div className="kb-row">
      {status === 'stale' && <button type="button" className="tiwi-btn" onClick={() => location.reload()}>{lang === 'fr' ? 'Recharger Kibo' : 'Reload Kibo'}</button>}
      {status !== 'done' && status !== 'conflict' && status !== 'stale' && <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={status === 'waiting'} onClick={start}>
        {lang === 'fr' ? 'Transférer vers Tiwi' : 'Transfer to Tiwi'}
      </button>}
      <button type="button" className="tiwi-btn" disabled={status === 'stale'} onClick={() => downloadBackup(exportProgressJSON())}>
        {lang === 'fr' ? 'Sauvegarder en JSON' : 'Save as JSON'}
      </button>
    </div>
  </aside>;
}

async function copy(text: string): Promise<Status> {
  const checked = readBackup(text);
  if (!checked.ok || !navigator.locks) return 'failed';
  const { backup } = checked;
  const catalog = backup.catalog ? readWorkspace(backup.catalog.text).catalog : null;
  if (backup.catalog && !catalog) return 'failed';
  return navigator.locks.request(TRANSFER_LOCK, { ifAvailable: true }, async (lock): Promise<Status> => {
    if (!lock) return 'busy';
    return await insertTransfer(catalog, () => stageProgress(localStorage, backup)) ? 'done' : 'conflict';
  });
}

export function TransferReceiver() {
  const { lang } = useI18n();
  const [status, setStatus] = useState<Status>('waiting');
  useEffect(() => {
    const source = window.opener;
    if (!source || window !== window.top) return setStatus('failed');
    const timer = window.setTimeout(() => { stop(); setStatus('failed'); }, timeout);
    function stop() {
      window.clearTimeout(timer);
      window.removeEventListener('message', receive);
    }
    async function receive(event: MessageEvent) {
      if (event.origin !== KIBO || event.source !== source || typeof event.data?.backup !== 'string') return;
      stop();
      const result = await copy(event.data.backup).catch(() => 'failed' as const);
      setStatus(result);
      if (result === 'done') history.replaceState(null, '', '/app/');
      source.postMessage(result, KIBO);
      window.opener = null;
    }
    window.addEventListener('message', receive);
    source.postMessage('tiwi-ready', KIBO);
    return stop;
  }, []);
  return <main className="tiwi-page tiwi-start">
    <h1>Tiwi</h1>
    <p role="status">{messages[lang][status]}</p>
    {status !== 'waiting' && <button className="tiwi-btn tiwi-btn-primary" type="button" onClick={() => {
      history.replaceState(null, '', '/app/');
      location.reload();
    }}>{lang === 'fr' ? 'Ouvrir Tiwi' : 'Open Tiwi'}</button>}
  </main>;
}
