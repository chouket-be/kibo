import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/tokens.css';
import './styles/global.css';
import './sprint/sprint.css';
import './sprint/theme.css';
import './wizard/wizard.css';
import { applyCourses } from './setup-courses';
import type { CourseMeta } from './types/course';
import type { Settings } from './types/setup';
import { get } from './sprint/api';
import { Connectors } from './wizard/Connectors';
import { Wizard } from './wizard/Wizard';

const root = createRoot(document.getElementById('root')!);
const show = (node: ReactNode) => root.render(<StrictMode>{node}</StrictMode>);

async function start() {
  const { settings, courses } = await get<{ settings: Settings; courses: CourseMeta[] }>('/api/app');
  const hash = window.location.hash;
  if (hash === '#connexions') return show(<Connectors />);
  if (hash === '#cours' || settings.step !== 'done' || !courses.length)
    return show(<Wizard initial={settings} from={hash === '#cours' ? 'exams' : undefined} />);
  // The planner reads the courses as soon as it is loaded: they come first
  applyCourses(courses, settings);
  const [{ SprintApp }, { StudyProvider }] = await Promise.all([import('./sprint/SprintApp'), import('./store/useStudyStore')]);
  show(
    <StudyProvider>
      <SprintApp dayEnd={settings.day.end} />
    </StudyProvider>
  );
}

start().catch((e: Error) => show(<p className="wizard error">{e.message}</p>));
