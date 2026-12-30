import type { StepId } from '../session/steps';
import type { Route } from '../utils/router';

export interface AssistantContext {
  mode: 'coach' | 'hints-only' | 'recall' | 'oral';
  /** A chapter the engine prepared: the assistant reads its text and the student's mistakes. */
  ref?: { courseId: string; chapterId: string };
  screen?: string;
}

/** What the assistant may do on this screen. Null: it is off. */
export function assistantFor(route: Route, on: { engine: boolean; title?: string; step?: StepId }): AssistantContext | null {
  if (route.name === 'course-exam') return null;
  if (route.name !== 'chapter') return { mode: 'coach' };
  const spoken = on.engine && (on.step === 'recall' || on.step === 'oral') ? on.step : null;
  const mode = spoken ?? (route.tab === 'exercises' ? 'hints-only' : 'coach');
  if (on.engine) return { mode, ref: { courseId: route.courseId, chapterId: route.chapterId } };
  return { mode, ...(on.title ? { screen: `Chapter on screen: ${on.title}` } : {}) };
}
