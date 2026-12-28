import type { Sm2Rating, Sm2State } from '../store/state';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

/** Pure SM-2 step calculation. */
export function computeNextSm2(prev: Sm2State | undefined, rating: Sm2Rating, now = Date.now()): Sm2State {
  const ease0 = prev?.ease ?? 2.5;
  const reps0 = prev?.reps ?? 0;
  const interval0 = prev?.interval ?? 0;
  const lapses0 = prev?.lapses ?? 0;

  if (rating === 1) {
    // Again: reset reps, short re-learning interval (10 minutes)
    return {
      interval: 0,
      ease: Math.max(1.3, +(ease0 - 0.2).toFixed(2)),
      reps: 0,
      lapses: lapses0 + 1,
      due: now + 10 * MIN_MS,
      lastReviewed: now,
    };
  }

  let interval: number;
  let ease = ease0;

  if (rating === 2) {
    // Hard
    ease = Math.max(1.3, +(ease0 - 0.15).toFixed(2));
    interval = reps0 === 0 ? 0.5 : Math.max(1, Math.round(interval0 * 1.2));
  } else if (rating === 3) {
    // Good
    if (reps0 === 0) interval = 1;
    else if (reps0 === 1) interval = 6;
    else interval = Math.max(1, Math.round(interval0 * ease0));
  } else {
    // Easy
    ease = +(ease0 + 0.15).toFixed(2);
    if (reps0 === 0) interval = 4;
    else if (reps0 === 1) interval = 10;
    else interval = Math.max(1, Math.round(interval0 * ease0 * 1.3));
  }

  return {
    interval,
    ease,
    reps: reps0 + 1,
    lapses: lapses0,
    due: now + interval * DAY_MS,
    lastReviewed: now,
  };
}

export function formatIntervalLabel(prev: Sm2State | undefined, rating: Sm2Rating): string {
  if (rating === 1) return '10m';
  const next = computeNextSm2(prev, rating, 0);
  if (next.interval < 1) return `${Math.round(next.interval * 24)}h`;
  if (next.interval === 1) return '1d';
  if (next.interval < 30) return `${next.interval}d`;
  const months = (next.interval / 30).toFixed(1).replace(/\.0$/, '');
  return `${months}mo`;
}

export function previewIntervals(prev: Sm2State | undefined): Record<Sm2Rating, string> {
  return {
    1: formatIntervalLabel(prev, 1),
    2: formatIntervalLabel(prev, 2),
    3: formatIntervalLabel(prev, 3),
    4: formatIntervalLabel(prev, 4),
  };
}
