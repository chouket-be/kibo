import { get, post } from './api';
import { engineChanged } from './client';
import type { AppState, ExamSetup } from './setup';

export const readExams = async () => (await get<AppState>('/api/app')).settings.exams;

/** The engine takes the whole list: it is read again at the moment of writing. */
export async function writeExams(change: (all: ExamSetup[]) => ExamSetup[]): Promise<ExamSetup[]> {
  const next = change(await readExams());
  await post('/api/settings', { exams: next });
  engineChanged();
  return next;
}


