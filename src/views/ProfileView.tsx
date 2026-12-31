import { useRef, useState } from 'react';
import { ShareKibo } from '../components/ShareKibo';
import { TextSize } from '../components/ReadingMenu';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ActivityGlyph, Glyph, PageHeader } from '../components/Kibo';
import { ServiceLogo } from '../components/ServiceLogo';
import { fmt, useI18n } from '../i18n';
import { useCourseCatalog } from '../store/courseStore';
import { LearningCards } from './LearningCards';
import { Connections } from '../engine/Connections';
import { Knowledge } from '../engine/Knowledge';
import { Rhythm } from './Rhythm';
import { useStudyStore } from '../store/useStudyStore';
import { restoreCard } from '../store/learner';
import { readBackup, restoreProfile } from '../store/profile';
import { restoreRefused, saveState, withDefaults } from '../store/state';

export function ProfileView() {
  const { lang, setLang, t } = useI18n();
  const { isCustom, engine, termConfig, importJsonText } = useCourseCatalog();
  const { state, syncStatus, syncUser, syncNow, syncOff, cycleTheme, toggleReadingFont, exportProgressJSON, importProgressJSON, undoProgressImport, saveIsNewer } = useStudyStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingProgress, setPendingProgress] = useState<string | null>(null);

  const [atRisk, setAtRisk] = useState<{ text: string; losses: string[] } | null>(null);

  const handleExport = () => {
    const blob = new Blob([exportProgressJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atelier-study-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      // Nothing to lose on a device that has no progress yet.
      if (state.updatedAt > 0) setPendingProgress(txt);
      else void applyProgress(txt);
    });
    e.target.value = '';
  };

  /** A backup with courses restores them first: the progress belongs to their term. */
  const applyProgress = async (txt: string, acceptedLosses: string[] = []) => {
    setPendingProgress(null);
    const backup = readBackup(txt);
    if (restoreRefused(saveIsNewer, backup?.catalog?.term.storageKey)) {
      window.alert(t.app.saveNewer);
      return;
    }
    if (backup?.catalog) {
      const { term, courses } = backup.catalog;
      const res = await importJsonText(JSON.stringify({ kind: 'term-bundle', term, courses }), acceptedLosses);
      if (!res.ok) {
        if ('losses' in res) setAtRisk({ text: txt, losses: res.losses });
        else window.alert(res.errors.join(' '));
        return;
      }
      // Another term: its progress is put where it will be read when the courses change.
      if (term.storageKey && term.storageKey !== termConfig.storageKey) {
        saveState(withDefaults(backup), term.storageKey);
        restoreProfile(txt);
        restoreCard(txt);
        return;
      }
    }
    const res = importProgressJSON(txt);
    if (!res.ok) window.alert(res.error ?? t.sidebar.importError);
  };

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
      {engine.present && <Knowledge />}
      <LearningCards />
      <Rhythm />
      {engine.present && <Connections />}
      <details className="kibo-disclosure">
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
          <button type="button" className="kb-link kb-tap" onClick={handleExport}>{t.common.save}</button>
        </div>
        <div className="kb-row kb-split">
          <span className="kb-row"><Glyph name="import" /><span>{t.sidebar.importAria}</span></span>
          <button type="button" className="kb-link kb-tap" onClick={() => fileRef.current?.click()}>{t.common.import}</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json" hidden onChange={handleImport} />
        {undoProgressImport && (
          <div role="status" className="kb-row kb-caption">
            <span>{t.sidebar.progressReplaced}</span>
            <button type="button" className="kb-link" onClick={undoProgressImport}>
              <ActivityGlyph name="reset" />
              <span>{t.sidebar.undoProgress}</span>
            </button>
          </div>
        )}
        <a className="kb-link kb-tap" href="https://kibo.chouket.be/nouveautes.html" target="_blank" rel="noreferrer">{t.about.news}</a>
        <a className="kb-link kb-tap" href="https://kibo.chouket.be/confidentialite.html" target="_blank" rel="noreferrer">{t.about.privacy}</a>
        {/* Desktop app only: the main process takes this link (desktop/main.cjs). */}
        {window.atelierInstaller && (
          <a className="kb-link kb-tap" href="kibo://reset">
            <Glyph name="refresh" /> {t.sidebar.restartSetup}
          </a>
        )}
        </div>
      </details>
      {!engine.present && <a className="kb-link kb-tap" href="#/start">{t.web.setup}</a>}
      <div><a className="kb-link kb-tap" href="#/feedback/profile">{t.feedback.title}</a></div>
      <ShareKibo />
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
      {pendingProgress !== null && (
        <ConfirmDialog
          title={t.sidebar.replaceProgressTitle}
          confirmLabel={t.sidebar.replaceProgress}
          onCancel={() => setPendingProgress(null)}
          onConfirm={() => void applyProgress(pendingProgress)}
        >
          <p>{t.sidebar.replaceProgressBody}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
