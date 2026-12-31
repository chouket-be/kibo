import type { StepId } from '../session/steps';
import type { Route } from '../utils/router';

export interface AssistantContext {
  mode: 'coach' | 'hints-only' | 'recall' | 'oral';
  /** The chapter on screen: the assistant reads its text and the student's mistakes. */
  ref?: { courseId: string; chapterId: string };
  /** A course of the student's own: the engine holds none of its text, the window sends it with the question. */
  own?: boolean;
  screen?: string;
  exerciseId?: string;
}

/** What the assistant may do on this screen. Null: it is off. */
export function assistantFor(route: Route, on: { engine: boolean; desktop?: boolean; title?: string; step?: StepId; exercise?: { id: string; marked: boolean } }): AssistantContext | null {
  if (route.name === 'course-exam') return null;
  if (route.name !== 'chapter' && route.name !== 'work') return { mode: 'coach' };
  const onExercise = route.name === 'chapter' ? route.tab === 'exercises' : route.step === 'exercises';
  const step = on.step ?? (route.name === 'work' ? route.step : undefined);
  const spoken = on.engine && (step === 'recall' || step === 'oral') ? step : null;
  const exercise = onExercise ? on.exercise : undefined;
  const mode = spoken ?? (onExercise && !exercise?.marked ? 'hints-only' : 'coach');
  if (on.engine || on.desktop)
    return { mode, ref: { courseId: route.courseId, chapterId: route.chapterId }, ...(on.engine ? {} : { own: true }), ...(exercise ? { exerciseId: exercise.id } : {}) };
  return { mode, ...(on.title ? { screen: `Chapter on screen: ${on.title}` } : {}) };
}
