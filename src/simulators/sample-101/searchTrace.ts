export interface SearchStep {
  low: number;
  high: number;
  mid: number;
  /** 'right' and 'left' name the side that is kept. */
  outcome: 'found' | 'right' | 'left';
}

/** Comparisons made on the closed interval [low, high]. The target is absent when the last one is not 'found'. */
export function binarySearch(values: readonly number[], target: number): SearchStep[] {
  if (!Number.isSafeInteger(target)) throw new Error('The target must be an integer.');
  if (!values.every((v, i) => Number.isSafeInteger(v) && (i === 0 || values[i - 1] <= v)))
    throw new Error('The array must contain integers sorted in ascending order.');
  const steps: SearchStep[] = [];
  let low = 0;
  let high = values.length - 1;
  while (low <= high) {
    const mid = low + Math.floor((high - low) / 2);
    const outcome = values[mid] === target ? 'found' : values[mid] < target ? 'right' : 'left';
    steps.push({ low, high, mid, outcome });
    if (outcome === 'found') break;
    if (outcome === 'right') low = mid + 1;
    else high = mid - 1;
  }
  return steps;
}
