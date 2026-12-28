import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/tokens.css';
import './styles/global.css';
import { App } from './App';
import { CourseProvider } from './store/courseStore';
import { StudyProvider } from './store/useStudyStore';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CourseProvider>
      <StudyProvider>
        <App />
      </StudyProvider>
    </CourseProvider>
  </StrictMode>
);
