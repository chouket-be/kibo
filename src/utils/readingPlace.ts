/** Where the student is in a lesson, kept on the device: the section, and how far down it. */
export type Place = [section: string, down: number];

export const placeKey = (courseId: string, chapterId: string) => `tiwi:at:${courseId}:${chapterId}`;

let followed = false;
let shown = false;
// The app writes the section being read into the address without this event: only a link followed fires it
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { followed = true; }, { once: true });

/**
 * The place to come back to: only for the first lesson shown since the page loaded, and never over a link to a section
 * (search, notes, "reread").
 */
export function placeToRestore(key: string, asked: string | undefined): Place | null {
  if (shown || (asked && followed)) return null;
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as Place | null;
  } catch {
    return null;
  }
}

export const lessonShown = (): void => {
  shown = true;
};
