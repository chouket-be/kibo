/** The download of documents from a course site, as the engine tells it. */
export interface Scan {
  stage: 'idle' | 'signin' | 'scanning' | 'done' | 'error';
  courses: { courseId: string; stage: string; added: string[]; error?: string }[];
  doing: string;
  error?: string;
  gestures?: { site: string; need: 'signin' | 'access'; count: number }[];
}

/** Before the first download, and after one that left a course behind because its site asked to sign in again. */
export const needsSignIn = (scan: { stage: string; courses: { stage: string }[] }) =>
  scan.stage === 'signin' || (scan.stage === 'done' && scan.courses.some((c) => c.stage === 'signin'));
