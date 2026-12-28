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
  summary: 'Practice retrieving an answer, then use a forgetting curve to understand why the timing of the next review matters.',
  simulatorIds: ['retention-curve'],
  estimatedMinutes: 30,
  sections: [
    {
      id: 'active-recall',
      title: 'Active Recall',
      questionIds: ['q-recall'],
      markdown: `
Reading a familiar solution can feel like knowing how to solve the problem. Close the page instead. Can you reconstruct the first step, explain why it works and finish without a hint? That effort to produce an answer from memory is **active recall**.

Try it with a definition. Write what “active recall” means without looking back. Compare your answer with the paragraph above. If you wrote only “review the material”, add the missing distinction: produce an answer **before** consulting the source. Try again later without the correction in sight.

:::tip
Use the **Quiz** and **Flashcards** tabs right after reading a section instead of highlighting everything. In the SM-2 review schedule, choosing **Again** means retrieval failed. The repetition count starts over so you can practise again soon rather than wait through a long interval.
:::
`.trim(),
      keyPoints: ['Retrieval practice beats passive review.'],
    },
    {
      id: 'spaced-repetition',
      title: 'Spaced Repetition',
      simulatorIds: ['retention-curve'],
      questionIds: ['q-01'],
      exerciseIds: ['ex-01'],
      markdown: `
Under a simple exponential forgetting model, retention decays over elapsed time $t$:

$$R(t) = e^{-t / S}$$

Here $t$ is the time since practice and $S$ is a positive time scale called **memory stability**. Use the same unit for both. The model starts at $R(0)=1$ and predicts a probability, not a deadline or a personal grade.

:::example Choosing a review interval
For $S=4$ days, waiting two days gives $R(2)=e^{-2/4}\\approx 0.61$. Waiting four days gives $R(4)=e^{-1}\\approx 0.37$. For a more stable memory with $S=8$ days, those same four days give $e^{-4/8}\\approx 0.61$ again. What matters is the ratio $t/S$.
:::

In the experiment below, keep the delay fixed and double stability. Then double the delay too. Explain why the two changes cancel out.

:::example Reading recall times
Suppose the time to recall an answer in a practice session is approximately normal, with mean $\\mu = 20$ seconds and standard deviation $\\sigma = 4$ seconds.

![Bell curve of recall times. The central shaded area runs from 16 to 24 seconds, centered on 20 seconds.](./normal-distribution.svg)

**Recall time (seconds).** The horizontal axis measures time and the vertical axis shows probability density. About 68% of answers fall within one standard deviation of the mean: $20 - 4 = 16$ to $20 + 4 = 24$ seconds. This describes response speed, not the probability of remembering.
:::
`.trim(),
      keyPoints: ['At a fixed delay, greater stability means better recall. Equal ratios $t/S$ give equal predictions.'],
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
    {
      id: 'q-recall',
      type: 'mcq',
      q: 'Which action tests active recall?',
      options: ['Read a solution twice', 'Reconstruct the first step with the solution hidden', 'Underline the answer'],
      answer: 1,
      explain: 'Reconstruction requires retrieval. Rereading and underlining leave the answer in sight, so familiarity can mask a gap.',
    },
  ],
  exercises: [
    {
      id: 'ex-01',
      title: 'Compute decay after 2 days',
      source: 'Sample sheet',
      difficulty: 'easy',
      statement: 'Assuming $S = 4$ days, compute $R(2)$ using $R(t) = e^{-t/S}$.',
      hints: ['Express the delay and stability in the same unit.', 'Substitute $t = 2$ and $S = 4$ into the exponent.'],
      solution: '$$R(2) = e^{-2/4} = e^{-0.5} \\approx 0.607 \\text{ (60.7\\%)}.$$',
    },
  ],
};
