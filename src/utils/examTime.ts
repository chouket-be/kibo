/** Text of an optional field; empty when it still says "TBA". */
export const known = (text: string | undefined): string => {
  const s = text?.trim() ?? '';
  return s.toUpperCase() === 'TBA' ? '' : s;
};

export function daysUntil(dateIso: string, now = new Date()): number {
  const target = new Date(dateIso);
  const startNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((startTarget - startNow) / (1000 * 60 * 60 * 24));
}

export interface CountdownLabels {
  tba: string;
  daysLeft: string;
  tomorrow: string;
  today: string;
  done: string;
}

export function formatCountdown(dateIso: string, now = new Date(), labels?: CountdownLabels): string {
  const d = daysUntil(dateIso, now);
  if (Number.isNaN(d)) return labels?.tba ?? 'TBA';
  if (d > 1) return (labels?.daysLeft ?? '{n}d left').replace('{n}', String(d));
  if (d === 1) return labels?.tomorrow ?? 'Tomorrow';
  if (d === 0) return labels?.today ?? 'Today';
  return labels?.done ?? 'Done';
}

export function formatTimerMMSS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
