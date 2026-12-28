import { CourseMeta } from '../../types/course';
import { ch00 } from './chapters/ch00';
import { ch01 } from './chapters/ch01';
import { ch02 } from './chapters/ch02';

export const sample101Meta: CourseMeta = {
  id: 'sample-101',
  code: 'SAMPLE101',
  title: 'Learning by Experiment: Memory, Networks & Algorithms',
  shortTitle: 'Sample Course',
  professor: 'Prof. Ada Lovelace',
  colorVar: 'var(--course-2241)',
  softColorVar: 'var(--course-2241-soft)',
  exam: {
    dateIso: '2027-01-14T09:00:00+01:00',
    dateLabel: 'Thu 14 Jan 2027',
    timeLabel: '09:00 – 11:00',
    durationLabel: '2h',
    format: 'Written',
    room: 'Room A.01',
    conditions: 'Closed book',
    weightSummary: '100% written exam',
  },
  professorAdviceMarkdown: `
Predict before running each experiment. In the exam, show your intermediate steps and justify why the result follows. Practise once without notes, then use the worked solutions to find the first step where you went wrong.
`.trim(),
  plannedChapters: [
    {
      id: 'ch00',
      num: 0,
      title: ch00.title,
      sourceLabel: 'Lecture 0',
      description: ch00.summary,
    },
    {
      id: 'ch01',
      num: 1,
      title: ch01.title,
      sourceLabel: 'Lecture 1',
      description: ch01.summary,
    },
    {
      id: 'ch02',
      num: 2,
      title: ch02.title,
      sourceLabel: 'Lecture 2',
      description: ch02.summary,
    },
  ],
  chapters: [ch00, ch01, ch02],
};
