import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import '@chouket-be/tokens/fonts.css';
import '@chouket-be/tokens/tokens.css';
import '@chouket-be/tokens/motion.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/tiwi/motion.css';
import './styles/tiwi/carnet.css';
import './styles/tiwi/pedagogy.css';
import './styles/tiwi/activities.css';
import './styles/tiwi/lesson.css';
import './styles/tiwi-app.css';
import './styles/tiwi-courses.css';
import './styles/tiwi-planning.css';
import './styles/tiwi-chapter.css';
import { App } from './App';
import { hasPendingTransfer, recoverTransfer, TIWI, TRANSFER_LOCK, type TransferRecoveryStatus } from './store/webTransfer';
import { TransferReceiver, TransferRecovery } from './web/Transfer';
import { I18nProvider } from './i18n';
import { CourseProvider } from './store/courseStore';
import { StudyProvider } from './store/useStudyStore';
import { VisibleCatalog } from './store/visibleCatalog';

const isElectronApp = typeof window !== 'undefined' && typeof window.atelierInstaller !== 'undefined';
if (!isElectronApp && import.meta.env.PROD && 'serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration failures (e.g. restricted browsing contexts).
    });
  });
}

const root = createRoot(document.getElementById('root')!);
const app = (
  <StrictMode>
    <I18nProvider>
      <CourseProvider>
        <StudyProvider>
          <VisibleCatalog>
            <App />
          </VisibleCatalog>
        </StudyProvider>
      </CourseProvider>
    </I18nProvider>
  </StrictMode>
);

async function openTiwiDesk() {
  const showApp = () => root.render(app);
  let recovery: TransferRecoveryStatus = 'none';
  try {
    if (!navigator.locks) {
      if (hasPendingTransfer(localStorage)) throw new Error('Transfer lock unavailable');
      showApp();
      return;
    }
    const locks = navigator.locks;
    while (true) {
      // A shared desk must not start with partially applied storage from an interrupted transfer.
      const needsRecovery = await locks.request(TRANSFER_LOCK, { mode: 'shared' }, () => {
        if (hasPendingTransfer(localStorage)) return true;
        if (recovery === 'none') showApp();
        else root.render(<I18nProvider><TransferRecovery status={recovery} onContinue={showApp} /></I18nProvider>);
        return new Promise<false>(resolve => window.addEventListener('pagehide', () => resolve(false), { once: true }));
      });
      if (!needsRecovery) return;
      const result = await locks.request(TRANSFER_LOCK, { ifAvailable: true }, lock => lock && recoverTransfer(localStorage));
      if (result === null) throw new Error('Close other Tiwi tabs before recovering');
      if (result !== 'none') recovery = result;
    }
  } catch {
    root.render(<I18nProvider><TransferRecovery status="blocked" onContinue={() => location.reload()} /></I18nProvider>);
  }
}

if (location.origin === TIWI && location.hash === '#from-kibo') {
  // Do not boot the normal providers before the copy is decided.
  root.render(<I18nProvider><TransferReceiver /></I18nProvider>);
} else if (location.origin === TIWI) {
  void openTiwiDesk();
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
} else {
  root.render(app);
}
