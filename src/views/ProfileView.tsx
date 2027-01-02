import { useEffect, useRef, useState } from 'react';
import { ShareTiwi } from '../components/ShareTiwi';
import { TextSize } from '../components/ReadingMenu';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ActivityGlyph, Glyph, PageHeader } from '../components/Tiwi';
import { ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { LearningCards } from './LearningCards';
import { Connections } from '../engine/Connections';
import { Knowledge } from '../engine/Knowledge';
import { WebCheck } from '../engine/WebCheck';
import { UsageBars } from '../engine/Usage';
import { Rhythm } from './Rhythm';
import { useStudyStore } from '../store/useStudyStore';
import { readBackup, restoreBackup, type Backup } from '../store/profile';
import { backupExclusions, downloadBackup, reconnectCalendars } from '../store/webTransfer';
import { get } from '../engine/api';
import { settleCopyOffer } from '../engine/windowCopy';

export function ProfileView() {
  const { lang, setLang, t } = useI18n();
  const { isCustom, engine, termConfig, restoreCatalog } = useCourseCatalog();
  const { state, syncStatus, syncUser, syncNow, syncOff, cycleTheme, toggleReadingFont, exportProgressJSON, adoptRestoredProgress, undoProgressImport, saveIsNewer, retrySave } = useStudyStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  const restoring = window.location.hash === '#/profile?restore';
  useEffect(() => {
    if (restoring) {
      restoreButton.current?.focus();
      restoreButton.current?.scrollIntoView({ block: 'center' });
    }
  }, [restoring]);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  /** Counts the restores and undos: the rhythm form must start again from the profile they left. */
  const [restores, setRestores] = useState(0);
  const [pendingProgress, setPendingProgress] = useState<{ text: string; backup: Backup } | null>(null);
  const [atRisk, setAtRisk] = useState<{ text: string; losses: string[] } | null>(null);
  const [result, setResult] = useState<{ ok: true } | { ok: false; message: string; file?: string; rescue?: string } | null>(null);
  const storageError = lang === 'fr'
    ? 'Restauration non vérifiée. Garde les deux fichiers de secours et vérifie tes données avant de recommencer.'
    : 'Restore not verified. Keep both recovery files and check your data before trying again.';

  /** Asks before a backup takes the place of what is here. */
  const propose = (text: string) => {
    const checked = readBackup(text);
    if (checked.ok) setPendingProgress({ text, backup: checked.backup });
    else setResult({ ok: false, message: 'errors' in checked ? checked.errors.join(' ') :
      checked.reason === 'newer' ? t.app.saveNewer :
      checked.reason === 'version' ? (lang === 'fr' ? 'Version du format de sauvegarde non prise en charge.' : 'Unsupported backup format version.') :
      t.sidebar.importError });
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    void file.text().then(propose).catch(() => setResult({ ok: false, message: t.sidebar.importError }));
    e.target.value = '';
  };

  // The copy the engine holds, for a window that lost its own
  const fromCopy = window.location.hash === '#/profile?copy';
  useEffect(() => {
    if (!fromCopy) return;
    // On to the restore row, where the outcome is said; after a cancel the same link works again
    window.location.replace('#/profile?restore');
    setResult(null);
    void get<{ copy: string | null }>('/api/backup')
      .then(({ copy }) => { if (copy) propose(copy); })
      .catch(() => setResult({ ok: false, message: t.sidebar.importError }));
  }, [fromCopy]);

  const applyProgress = async (text: string, acceptedLosses: string[] = []) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setPendingProgress(null);
    setResult(null);
    let rescue: string | undefined;
    const from = { key: termConfig.storageKey, updatedAt: state.updatedAt };
    try {
      rescue = exportProgressJSON();
      const res = await restoreBackup(text, termConfig.storageKey, saveIsNewer,
        (catalog, key, prepare) => restoreCatalog(catalog, key, acceptedLosses, prepare),
        restored => adoptRestoredProgress(restored, from));
      if (res.ok) {
        setResult({ ok: true });
        settleCopyOffer();
      } else if ('losses' in res) setAtRisk({ text, losses: res.losses });
      else setResult({ ok: false, file: text, rescue,
        message: 'errors' in res ? res.errors.join(' ') : res.reason === 'newer' ? t.app.saveNewer : storageError });
    } catch {
      setResult({ ok: false, message: storageError, file: text, rescue });
    } finally {
      busyRef.current = false;
      setBusy(false);
      // An answer given meanwhile was refused while the restored progress was in its place.
      retrySave();
      setRestores(count => count + 1);
    }
  };

  const undoRestore = async () => {
    if (!undoProgressImport || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const undone = await undoProgressImport().catch(() => false);
    setResult(undone ? null : { ok: false, message: lang === 'fr' ? 'Annulation non vérifiée. Sauvegarde tes données avant de réessayer.' : 'Undo not verified. Save your data before trying again.' });
    busyRef.current = false;
    setBusy(false);
    retrySave();
    setRestores(count => count + 1);
  };

  const preview = pendingProgress?.backup;
  const answers = preview && Object.keys(preview.progress.quizResults).length + Object.keys(preview.progress.sm2Cards).length +
    Object.keys(preview.progress.exerciseGrades).length + Object.keys(preview.progress.attempts).length;
  const timestamp = preview?.exportedAt ?? preview?.progress.updatedAt;
  const savedOn = timestamp
    ? new Date(timestamp).toLocaleString(lang)
    : (lang === 'fr' ? 'Date non indiquée' : 'No date in this file');

  const themeLabel = t.themes[state.theme];

  const syncText = syncStatus === 'synced' ? t.sidebar.synced : syncStatus === 'syncing' ? t.sidebar.syncing : t.sidebar.localOnly;

  const row = (label: string, action: string, onClick: () => void, aria?: string) => (
    <div className="kb-row kb-split">
      <span>{label}</span>
      <button type="button" className="kb-link kb-tap" onClick={onClick} aria-label={aria}>{action}</button>
    </div>
  );

  return (
    <>
      <PageHeader title={t.nav.profile} />
      {/* Beside the page it is in the sidebar, which a phone does not have */}
      {engine.connected && <UsageBars className="kb-usage-phone tiwi-card" />}
      {engine.present && <Knowledge />}
      <LearningCards />
      <Rhythm key={restores} />
      {engine.present && <Connections />}
      <details className="tiwi-disclosure" open={restoring}>
        <summary>
          <span className="kb-row">
            <Glyph name="settings" />
            <span>{t.nav.settings}</span>
          </span>
        </summary>
        <div className="kb-stack">
        {isCustom && (
          <div className="kb-row kb-split">
            <span>{t.sessionForm.title}</span>
            <a className="kb-link kb-tap" href="#/session">{t.hub.editSession}</a>
          </div>
        )}
        {engine.present && <WebCheck />}
        <TextSize />
        <div className="kb-row kb-split">
          <span className="kb-row"><Glyph name="theme" /><span>{t.sidebar.theme}</span></span>
          <button type="button" className="kb-link kb-tap" onClick={cycleTheme} aria-label={fmt(t.sidebar.switchThemeAria, { theme: themeLabel })}>{themeLabel}</button>
        </div>
        {row(t.common.language, lang.toUpperCase(), () => setLang(lang === 'en' ? 'fr' : 'en'))}
        {row(t.readingMenu.font, state.readingFont === 'serif' ? t.readingMenu.serif : t.readingMenu.sans, toggleReadingFont, t.sidebar.toggleFontAria)}
        {!syncOff && (
          <div className="kb-row kb-split">
            <span className="kb-row"><ServiceLogo name="cloudflare" /><span>{syncUser ? `Cloudflare (${syncUser})` : 'Cloudflare'}</span></span>
            <button type="button" className="kb-link kb-tap" onClick={() => void syncNow()}>{syncText}</button>
          </div>
        )}
        <div className="kb-row kb-split">
          <span className="kb-row"><Glyph name="export" /><span>{t.sidebar.exportAria}</span></span>
          <button type="button" className="kb-link kb-tap" onClick={() => downloadBackup(exportProgressJSON())}>{t.common.save}</button>
        </div>
        <div className="kb-row kb-split">
          <span className="kb-row"><Glyph name="import" /><span>{t.sidebar.importAria}</span></span>
          <button ref={restoreButton} type="button" className="kb-link kb-tap" disabled={busy} onClick={() => fileRef.current?.click()}>{t.common.import}</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json" hidden onChange={handleImport} />
        <p className="kb-caption">{backupExclusions[lang]} <a className="kb-link" href="#/import?calendars">{reconnectCalendars[lang]}</a></p>
        {busy && <p role="status">{lang === 'fr' ? 'Vérification et restauration…' : 'Verifying and restoring…'}</p>}
        {result?.ok && <p role="status">{lang === 'fr'
          ? 'Restauration vérifiée sur cet appareil.'
          : 'Restore verified on this device.'} <a className="kb-link" href="#/import?calendars">{reconnectCalendars[lang]}</a></p>}
        {result && !result.ok && <div role="alert" className="tiwi-error">
          <span>{result.message}</span>
          <div className="kb-row">
            {result.file && <button type="button" className="tiwi-btn" onClick={() => downloadBackup(result.file!)}>
              {lang === 'fr' ? 'Télécharger le fichier à restaurer' : 'Download the file to restore'}
            </button>}
            {result.rescue && <button type="button" className="tiwi-btn" onClick={() => downloadBackup(result.rescue!)}>
              {lang === 'fr' ? 'Télécharger les données d’avant' : 'Download the previous data'}
            </button>}
          </div>
        </div>}
        {undoProgressImport && result?.ok !== false && (
          <div role="status" className="kb-row kb-caption">
            <span>{t.sidebar.progressReplaced}</span>
            <button type="button" className="kb-link" disabled={busy} onClick={() => void undoRestore()}>
              <ActivityGlyph name="reset" />
              <span>{t.sidebar.undoProgress}</span>
            </button>
          </div>
        )}
        <a className="kb-link kb-tap" href="https://tiwi.chouket.be/nouveautes.html" target="_blank" rel="noreferrer">{t.about.news}</a>
        <a className="kb-link kb-tap" href="https://tiwi.chouket.be/confidentialite.html" target="_blank" rel="noreferrer">{t.about.privacy}</a>
        {/* Desktop app only: the main process takes this link (desktop/main.cjs). */}
        {window.atelierInstaller && (
          <a className="kb-link kb-tap" href="tiwi://reset">
            <Glyph name="refresh" /> {t.sidebar.restartSetup}
          </a>
        )}
        </div>
      </details>
      {!engine.present && <a className="kb-link kb-tap" href="#/start">{t.web.setup}</a>}
      <div><a className="kb-link kb-tap" href="#/feedback/profile">{t.feedback.title}</a></div>
      <ShareTiwi />
      {atRisk && (
        <ConfirmDialog
          title={t.importView.lossTitle}
          confirmLabel={t.importView.lossConfirm}
          onCancel={() => setAtRisk(null)}
          onConfirm={() => { setAtRisk(null); void applyProgress(atRisk.text, atRisk.losses); }}
        >
          <p>{t.importView.lossBody}</p>
          <ul>{atRisk.losses.map((loss) => <li key={loss}>{loss}</li>)}</ul>
        </ConfirmDialog>
      )}
      {pendingProgress && preview && (
        <ConfirmDialog
          title={t.sidebar.replaceProgressTitle}
          confirmLabel={t.sidebar.replaceProgress}
          onCancel={() => setPendingProgress(null)}
          onConfirm={() => void applyProgress(pendingProgress.text)}
        >
          <p>{t.sidebar.replaceProgressBody}</p>
          <ul>
            <li>{savedOn}</li>
            <li>{preview.catalog
              ? (lang === 'fr' ? `${preview.catalog.courseCount} cours dans le fichier` : `Courses in the file: ${preview.catalog.courseCount}`)
              : (lang === 'fr' ? 'Aucun catalogue dans le fichier' : 'No catalog in the file')}</li>
            <li>{lang === 'fr' ? `Réponses et révisions : ${answers}` : `Answers and reviews: ${answers}`}</li>
          </ul>
          <p>{backupExclusions[lang]}</p>
          <button type="button" className="tiwi-btn" onClick={() => downloadBackup(exportProgressJSON())}>
            {lang === 'fr' ? 'Sauvegarder mes données actuelles' : 'Back up my current data'}
          </button>
        </ConfirmDialog>
      )}
    </>
  );
}
