import type { Sm2Rating, Sm2State } from '../store/state';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

/** Count cards in this deck, not rating actions or only the visible subset. */
export function deckCounts(cards: readonly { key: string }[], progress: Record<string, Sm2State>, now: number) {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  let due = 0, unseen = 0, rated = 0;
  for (const { key } of cards) {
    const card = progress[key];
    if (!card) {
      unseen++;
      continue;
    }
    if (card.due <= now) due++;
    if (card.lastReviewed >= midnight && card.lastReviewed <= now) rated++;
  }
  return { due, unseen, rated };
}

export function isPracticeRating(card: Sm2State | undefined, now = Date.now()): boolean {
  return card !== undefined && card.due > now;
}

/** Early successes don't advance the schedule. Repeated lapses don't restart the same short wait. */
export function computeNextSm2(prev: Sm2State | undefined, rating: Sm2Rating, now = Date.now()): Sm2State {
  if (prev && isPracticeRating(prev, now) && (rating !== 1 || prev.interval === 0)) return { ...prev, lastReviewed: now };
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

export interface Sm2IntervalUnits {
  minutes: string;
  hours: string;
  day: string;
  days: string;
  months: string;
}

export function formatIntervalLabel(prev: Sm2State | undefined, rating: Sm2Rating, units?: Sm2IntervalUnits): string {
  if (rating === 1) return (units?.minutes ?? '{n}m').replace('{n}', '10');
  const next = computeNextSm2(prev, rating, prev?.due ?? 0);
  if (next.interval < 1) return (units?.hours ?? '{n}h').replace('{n}', String(Math.round(next.interval * 24)));
  if (next.interval === 1) return units?.day ?? '1d';
  if (next.interval < 30) return (units?.days ?? '{n}d').replace('{n}', String(next.interval));
  const months = (next.interval / 30).toFixed(1).replace(/\.0$/, '');
  return (units?.months ?? '{n}mo').replace('{n}', months);
}

export function previewIntervals(prev: Sm2State | undefined, units?: Sm2IntervalUnits): Record<Sm2Rating, string> {
  return {
    1: formatIntervalLabel(prev, 1, units),
    2: formatIntervalLabel(prev, 2, units),
    3: formatIntervalLabel(prev, 3, units),
    4: formatIntervalLabel(prev, 4, units),
  };
}
