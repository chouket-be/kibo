import type { Chapter } from '../../../types/course';

export const ch02: Chapter = {
  id: 'ch02', courseId: 'sample-101', num: 2,
  title: 'Binary search', estimatedMinutes: 25,
  summary: 'Use order to rule out candidates, prove that the search stops, and distinguish an absent value from a missed one.',
  sources: ['Kibo · original worked examples'], simulatorIds: ['binary-search'],
  sections: [
    {
      id: 'invariant', title: 'Why can we discard half?',
      markdown: `Imagine looking for a number in a sorted list. Reading every entry works, but one comparison can tell us about many entries. We use a nondecreasing array $A$ of length $n$, numbered from zero. The target $x$ is a **value**, not an index.

:::def Search invariant
At the beginning of each step, if $x$ occurs in the array, at least one occurrence is in the closed interval $[L,H]$. Both endpoints are candidates. Initially $L=0$ and $H=n-1$.
:::

:::algo One comparison
While $L \\le H$, choose $m=\\lfloor(L+H)/2\\rfloor$. Return $m$ if $A[m]=x$. If $A[m]<x$, set $L=m+1$; otherwise set $H=m-1$. If the loop ends, report absence.
:::

:::theorem Correctness and termination
**Proof.** Initially every index is a candidate. If $A[m]<x$, every entry at or before $m$ is at most $A[m]$, so none equals $x$. The right half preserves the invariant. The symmetric argument removes the right half when $A[m]>x$. An equality returns a valid index. Every other comparison removes at least the midpoint, so the number of candidates strictly decreases. Once the interval is empty, the invariant rules out any occurrence.
:::

:::warn The last candidate matters
The condition $L<H$ would skip a single remaining entry. On an empty array, $H=-1$ from the start: do not read a midpoint. If several values are equal, this algorithm returns **an** occurrence, not necessarily the first.
:::`,
      keyPoints: ['The array must be sorted. Keep both endpoints until a comparison eliminates one.', 'Exclude the midpoint after a mismatch. Stop only when $L>H$ or a match is found.'],
      questionIds: ['one-left'],
    },
    {
      id: 'trace', title: 'Read a trace and bound the cost',
      markdown: `Search for **42** in the array 3, 8, 13, 21, 34, 42, 55, 68, 79. Write the bounds before each comparison. Predict which part survives before looking at the decision.

:::example Finding 42 by hand
| Bounds | Middle index | Value | Decision |
| --- | --- | --- | --- |
| 0 to 8 | 4 | 34 | 34 is too small; keep 5 to 8 |
| 5 to 8 | 6 | 55 | 55 is too large; keep 5 to 5 |
| 5 to 5 | 5 | 42 | Return index 5 |

Three comparisons suffice. Change only the target to 41: the last value is too large, so $H=4$ while $L=5$. The empty interval proves absence.
:::

:::exam Worst case
A failed comparison leaves at most $\\lfloor n/2\\rfloor$ candidates. After $k$ mismatches at most $\\lfloor n/2^k\\rfloor$ remain. For $n>0$, choosing $k=\\lfloor\\log_2 n\\rfloor+1$ makes this zero. For nine entries the bound is four comparisons, not three. Searching for the largest entry actually takes four. This logarithmic bound assumes constant-time array access and excludes sorting.
:::

Try 42, then 41 and 79. Before each step, say which indices can no longer contain the target and why.`,
      keyPoints: ['For $n>0$ the worst case takes $\\lfloor\\log_2 n\\rfloor+1$ comparisons. An empty array requires none.'],
      simulatorIds: ['binary-search'], questionIds: ['cost'], exerciseIds: ['missing'],
    },
  ],
  glossary: [
    { id: 'invariant', term: 'Loop invariant', def: 'A statement true before the first iteration and preserved by each subsequent one.' },
    { id: 'bounds', term: 'Closed interval', def: 'An interval containing both endpoints when the lower bound does not exceed the upper bound.' },
  ],
  flashcards: [
    { id: 'smaller', q: 'What follows from $A[m]<x$ in a sorted array?', a: 'No index up to and including $m$ can match. Set $L=m+1$.' },
    { id: 'end', q: 'When is the closed search interval empty?', a: 'When $L>H$. Equality still leaves one candidate.' },
  ],
  quiz: [
    { id: 'one-left', type: 'tf', q: 'When $L=H$ the target must be absent.', answer: false, explain: 'One candidate remains. Compare it before concluding anything.' },
    { id: 'cost', type: 'mcq', q: 'What is the maximum number of midpoint comparisons for 16 entries?', options: ['4', '5', '16'], answer: 1, explain: 'The longest path has 16, 8, 4, 2, then 1 candidate. The fifth comparison tests the last entry; 16 would be a linear scan.' },
  ],
  exercises: [{
    id: 'missing', title: 'Prove that 60 is absent', source: 'Trace practice', difficulty: 'medium',
    statement: 'Trace a search for 60 in 3, 8, 13, 21, 34, 42, 55, 68, 79. Give every midpoint and the final bounds.',
    hints: ['Start with indices 0 to 8. Round the midpoint down.', 'After comparing 55, the remaining bounds are 7 and 8.'],
    solution: 'Index 4 gives 34, so keep 5 to 8. Index 6 gives 55, so keep 7 to 8. Index 7 gives 68, so set $H=6$. Now $L=7>6=H$: the search ends after three comparisons. Sorted order places 60 strictly between the adjacent values 55 and 68.',
  }],
};
