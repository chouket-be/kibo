/** The marker only needs to see the pages when something is drawn on them: words are already in the answer. */
export const drawn = (answer: string, pages: string[]): string[] | undefined => (pages.length && /\[Drawing:/i.test(answer) ? pages : undefined);
