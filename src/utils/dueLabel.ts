import { dateOf, daysBetween } from './mastery';

/** Which day an hour to come falls on, for the words that announce it. `later` happens with a device whose clock is ahead. */
export function dueDay(at: number, now: number): 'today' | 'tomorrow' | 'later' {
  const days = daysBetween(dateOf(now), dateOf(at));
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'later';
}
