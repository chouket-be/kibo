/** Codes of the last requests the engine refused, to join to a feedback when the student asks. Never their messages. */
const KEPT = 5;
let codes: string[] = [];

export function noteError(code: string | undefined): void {
  codes = [...codes, code ?? 'error'].slice(-KEPT);
}

export const recentErrors = (): string[] => codes;
