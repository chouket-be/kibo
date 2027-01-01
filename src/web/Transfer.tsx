import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { readWorkspace } from '../store/catalog';
import { useCourseCatalog } from '../store/courseStore';
import { readBackup } from '../store/profile';
import { useStudyStore } from '../store/useStudyStore';
import { backupExclusions, copyTransfer, downloadBackup, KIBO, reconnectCalendars, TIWI, TRANSFER_LOCK } from '../store/webTransfer';

const messages = {
  fr: {
    ready: 'Ferme les autres onglets Kibo et Tiwi, y compris les anciennes pages. Tes cours, ta progression, ton profil et ton bilan d’apprentissage seront copiés dans un nouvel onglet. Kibo reste intact.',
    stale: 'Cette page ne correspond pas à la copie enregistrée. Télécharge les données visibles ici avant de recharger Kibo. Le transfert direct est refusé.',
    waiting: 'Transfert en cours… Garde les deux onglets ouverts.',
    done: 'Copie vérifiée. Continue sur Tiwi. Les deux sites ne se synchronisent pas.',
    conflict: 'Tiwi contient déjà des données. Rien n’a été remplacé. Sauvegarde chaque version séparément depuis son profil.',
    busy: 'Ferme les autres onglets Tiwi puis réessaie depuis Kibo.',
    failed: 'Copie non confirmée. Vérifie Tiwi avant de restaurer le fichier JSON depuis Profil. Kibo reste intact.',
  },
  en: {
    ready: 'Close other Kibo and Tiwi tabs, including older pages. Your courses, progress, profile and learner card will be copied to a new tab. Kibo stays intact.',
    stale: 'This page differs from the saved copy. Download the data shown here before reloading Kibo. Direct transfer is refused.',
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
  const { exportProgressJSON, state, progressKey, unsavedProgress } = useStudyStore();
  const { termConfig } = useCourseCatalog();
  const [status, setStatus] = useState<Status>('ready');
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);
  const hasUnsaved = unsavedProgress.some(backup => backup.key === termConfig.storageKey);
  const latest = useRef({ state, progressKey, hasUnsaved, storageKey: termConfig.storageKey, exportProgressJSON });
  latest.current = { state, progressKey, hasUnsaved, storageKey: termConfig.storageKey, exportProgressJSON };

  function isCurrent() {
    const active = latest.current;
    try {
      return !active.hasUnsaved && active.progressKey === active.storageKey &&
        localStorage.getItem(active.storageKey) === JSON.stringify(active.state);
    } catch { return false; }
  }

  function start() {
    if (!isCurrent()) return setStatus('stale');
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
          if (!isCurrent()) return finish('stale');
          popup!.postMessage({ backup: latest.current.exportProgressJSON() }, TIWI);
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
    <span>{backupExclusions[lang]}</span>
    <div className="kb-row">
      {status === 'stale' && <button type="button" className="tiwi-btn" onClick={() => location.reload()}>{lang === 'fr' ? 'Recharger Kibo' : 'Reload Kibo'}</button>}
      {status !== 'done' && status !== 'conflict' && status !== 'stale' && <button type="button" className="tiwi-btn tiwi-btn-primary" disabled={status === 'waiting' || hasUnsaved} onClick={start}>
        {lang === 'fr' ? 'Transférer vers Tiwi' : 'Transfer to Tiwi'}
      </button>}
      <button type="button" className="tiwi-btn" onClick={() => downloadBackup(exportProgressJSON())}>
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
    return await copyTransfer(localStorage, catalog, backup) ? 'done' : 'conflict';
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
  const open = (hash = '') => {
    history.replaceState(null, '', `/app/${hash}`);
    location.reload();
  };
  return <main className="tiwi-page tiwi-start">
    <h1>Tiwi</h1>
    <p role="status">{messages[lang][status]}</p>
    <p>{backupExclusions[lang]}</p>
    {status !== 'waiting' && <div className="kb-row">
      <button className="tiwi-btn tiwi-btn-primary" type="button" onClick={() => open()}>{lang === 'fr' ? 'Ouvrir Tiwi' : 'Open Tiwi'}</button>
      {status === 'done' && <button className="tiwi-btn" type="button" onClick={() => open('#/import?calendars')}>{reconnectCalendars[lang]}</button>}
    </div>}
  </main>;
}

const recoveryText = {
  fr: {
    finished: 'La copie interrompue était déjà enregistrée. Vérifie tes données dans Tiwi.',
    'rolled-back': 'La copie inachevée a été annulée. Réessaie depuis Kibo ou utilise ton fichier JSON de secours.',
    conflict: 'Une autre page a changé les données pendant la copie. Vérifie chaque version séparément ; la récupération n’a pas écrasé ces modifications.',
    blocked: 'Tiwi ne peut pas vérifier le stockage. Ferme les autres onglets Tiwi puis réessaie. Si tu viens de Kibo, la copie n’a rien changé sur Kibo.',
  },
  en: {
    finished: 'The interrupted copy had already been saved. Check your data in Tiwi.',
    'rolled-back': 'The incomplete copy was rolled back. Retry from Kibo or use your recovery JSON.',
    conflict: 'Another page changed data during the copy. Check each version separately; recovery did not overwrite those changes.',
    blocked: 'Tiwi cannot verify storage. Close other Tiwi tabs and try again. If you came from Kibo, the copy did not change anything on Kibo.',
  },
};

export function TransferRecovery({ status, onContinue }: {
  status: keyof typeof recoveryText.en;
  onContinue: () => void;
}) {
  const { lang } = useI18n();
  return <main className="tiwi-page tiwi-start">
    <h1>Tiwi</h1>
    <p role={status === 'blocked' || status === 'conflict' ? 'alert' : 'status'}>{recoveryText[lang][status]}</p>
    <button className="tiwi-btn tiwi-btn-primary" type="button" onClick={onContinue}>
      {status === 'blocked' ? (lang === 'fr' ? 'Réessayer' : 'Try again') : (lang === 'fr' ? 'Ouvrir Tiwi' : 'Open Tiwi')}
    </button>
  </main>;
}
