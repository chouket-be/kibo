import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/tokens.css';
import './styles/global.css';
import { App } from './App';
import { CourseProvider } from './store/courseStore';
import { StudyProvider } from './store/useStudyStore';

if (import.meta.env.PROD && 'serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration failures (e.g. restricted browsing contexts).
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CourseProvider>
      <StudyProvider>
        <App />
      </StudyProvider>
    </CourseProvider>
  </StrictMode>
);
