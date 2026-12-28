import { Chapter } from '../../../types/course';

export const ch00: Chapter = {
  id: 'ch00',
  courseId: 'sample-101',
  num: 0,
  title: 'Spaced Repetition & Active Recall',
  sources: [
    'Lecture 0 — Sample slides',
    '[Roediger & Karpicke (2006) — Test-enhanced learning](https://pubmed.ncbi.nlm.nih.gov/16507066/)',
  ],
  summary: 'Minimal starter chapter demonstrating Kibo content types (Markdown, LaTeX, flashcards, quiz, exercises).',
  estimatedMinutes: 30,
  sections: [
    {
      id: 'active-recall',
      title: 'Active Recall',
      markdown: `
Testing yourself retrieves knowledge from memory and strengthens retention more effectively than passive re-reading.

:::tip
Use the **Quiz** and **Flashcards** tabs right after reading a section instead of highlighting everything.
:::
`.trim(),
      keyPoints: ['Retrieval practice beats passive review.'],
    },
    {
      id: 'spaced-repetition',
      title: 'Spaced Repetition',
      markdown: `
Under a simple exponential forgetting model, retention decays over elapsed time $t$:

$$R(t) = e^{-t / S}$$

where $S$ is memory stability, which increases each time you recall a concept before forgetting it.

:::example Reading recall times
Suppose the time to recall an answer in a practice session is approximately normal, with mean $\\mu = 20$ seconds and standard deviation $\\sigma = 4$ seconds.

![Bell curve of recall times. The central shaded area runs from 16 to 24 seconds, centered on 20 seconds.](./normal-distribution.svg)

**Recall time (seconds).** The horizontal axis measures time and the vertical axis shows probability density. About 68% of answers fall within one standard deviation of the mean: $20 - 4 = 16$ to $20 + 4 = 24$ seconds. This describes response speed, not the probability of remembering.
:::
`.trim(),
      keyPoints: ['Review right before forgetting to grow stability $S$.'],
    },
  ],
  glossary: [
    {
      id: 'g-recall',
      term: 'Active recall',
      def: 'Attempting to retrieve an answer from memory before consulting notes.',
    },
    {
      id: 'g-stability',
      term: 'Memory stability ($S$)',
      def: 'Time scale governing how slowly retention decays between reviews.',
    },
  ],
  flashcards: [
    {
      id: 'fc-01',
      q: 'What does $S$ represent in $R(t) = e^{-t/S}$?',
      a: 'Memory stability — larger $S$ means slower forgetting.',
      tag: 'Core',
    },
    {
      id: 'fc-02',
      q: 'Why does the SM-2 algorithm reset repetitions on rating **Again**?',
      a: 'A lapse signals the item needs a short re-learning interval before expanding spacing again.',
      tag: 'SM-2',
    },
  ],
  quiz: [
    {
      id: 'q-01',
      type: 'mcq',
      q: 'In $R(t) = e^{-t/S}$, what happens when $t = S$?',
      options: ['Retention drops to 0', 'Retention is $1/e \\approx 37\\%$', 'Retention is 50%', 'Retention is 100%'],
      answer: 1,
      explain: 'Substituting $t = S$ gives $e^{-1} \\approx 0.368$.',
    },
    {
      id: 'q-02',
      type: 'tf',
      q: 'Renaming a chapter ID mid-term preserves existing localStorage progress.',
      answer: false,
      explain: 'Progress keys embed `${courseId}:${chapterId}:${itemId}`, so IDs must stay stable.',
    },
  ],
  exercises: [
    {
      id: 'ex-01',
      title: 'Compute decay after 2 days',
      source: 'Sample sheet',
      difficulty: 'easy',
      statement: 'Assuming $S = 4$ days, compute $R(2)$ using $R(t) = e^{-t/S}$.',
      hints: ['Substitute $t = 2$ and $S = 4$ into the exponent.'],
      solution: '$$R(2) = e^{-2/4} = e^{-0.5} \\approx 0.607 \\text{ (60.7\\%)}.$$',
    },
  ],
};
