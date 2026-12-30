/** As the engine sends them (sprint/server/coach.ts). */
export interface PublicExercise {
  courseId: string;
  chapterId: string;
  id: string;
  kind: 'calculation' | 'explanation' | 'choice' | 'application';
  question: string;
  points: number;
  hints: string[];
}

export interface Mark {
  id: string;
  score: number;
  got: number;
  points: number;
  help: boolean;
  mistake: string;
  feedback: string;
  sectionId: string;
  criteria: { text: string; points: number; got: number; comment: string }[];
  modelAnswer: string;
}
