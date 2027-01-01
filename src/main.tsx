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
import { TIWI, TRANSFER_LOCK } from './store/webTransfer';
import { TransferReceiver } from './web/Transfer';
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

if (location.origin === TIWI && location.hash === '#from-kibo') {
  // Do not boot the normal providers: they immediately persist the sample state.
  root.render(<I18nProvider><TransferReceiver /></I18nProvider>);
} else if (location.origin === TIWI && navigator.locks) {
  // An open desk could save stale state over a new import. Other desks may coexist.
  void navigator.locks.request(TRANSFER_LOCK, { mode: 'shared' }, () => {
    root.render(app);
    return new Promise<void>(resolve => window.addEventListener('pagehide', () => resolve(), { once: true }));
  }).catch(() => root.render(app));
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
} else {
  root.render(app);
}
