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

createRoot(document.getElementById('root')!).render(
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
