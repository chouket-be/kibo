export function daysUntil(dateIso: string, now = new Date()): number {
  const target = new Date(dateIso);
  const startNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((startTarget - startNow) / (1000 * 60 * 60 * 24));
}

export function formatCountdown(dateIso: string, now = new Date()): string {
  const d = daysUntil(dateIso, now);
  if (Number.isNaN(d)) return 'TBA';
  if (d > 1) return `${d}d left`;
  if (d === 1) return 'Tomorrow';
  if (d === 0) return 'Today';
  return 'Done';
}

export function formatTimerMMSS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
