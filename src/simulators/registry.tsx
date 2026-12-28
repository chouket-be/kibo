import { Chapter, SimulatorDefinition } from '../types/course';
import { BinarySearch } from './sample-101/BinarySearch';
import { RetentionCurve } from './sample-101/RetentionCurve';

/** Register interactive course simulators here. */
export const SIMULATORS: SimulatorDefinition[] = [{
  id: 'retention-curve',
  courseId: 'sample-101',
  title: 'The forgetting curve',
  description: 'Compare elapsed time and memory stability to predict recall.',
  render: () => <RetentionCurve />,
}, {
  id: 'binary-search',
  courseId: 'sample-101',
  title: 'Binary search',
  description: 'Predict which half of a sorted array survives each comparison.',
  render: () => <BinarySearch />,
}];

export function getSimulator(id: string): SimulatorDefinition | undefined {
  return SIMULATORS.find((s) => s.id === id);
}

export const SIMULATOR_IDS = SIMULATORS.map((s) => s.id);

/** Simulators of a chapter: those that name the chapter, then those listed in the chapter itself. */
export function simulatorsFor(chapter: Chapter): SimulatorDefinition[] {
  const own = SIMULATORS.filter((s) => s.courseId === chapter.courseId && s.chapters?.includes(chapter.id));
  const listed = (chapter.simulatorIds ?? [])
    .map(getSimulator)
    .filter((s): s is SimulatorDefinition => !!s && !own.includes(s));
  return [...own, ...listed];
}
