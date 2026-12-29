/** « 45 min », « 1 h », « 1 h 30 »: written the same in both languages. */
export function duration(min: number): string {
  const hours = Math.floor(min / 60);
  const rest = min % 60;
  if (!hours) return `${rest}\u00a0min`;
  return rest ? `${hours}\u00a0h\u00a0${String(rest).padStart(2, '0')}` : `${hours}\u00a0h`;
}
