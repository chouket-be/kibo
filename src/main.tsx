import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import '@chouket-be/tokens/fonts.css';
import '@chouket-be/tokens/tokens.css';
import '@chouket-be/tokens/motion.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/kibo/motion.css';
import './styles/kibo/carnet.css';
import './styles/kibo/pedagogy.css';
import './styles/kibo/activities.css';
import './styles/kibo/lesson.css';
import './styles/kibo-app.css';
import './styles/kibo-courses.css';
import './styles/kibo-planning.css';
import './styles/kibo-chapter.css';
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
