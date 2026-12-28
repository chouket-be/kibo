import { CourseMeta } from '../../types/course';
import { ch00 } from './chapters/ch00';

export const sample101Meta: CourseMeta = {
  id: 'sample-101',
  code: 'SAMPLE101',
  title: 'Introduction to Effective Studying',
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
- Replace this course folder with your own lecture notes, TDs, and exam tips.
- Keep existing chapter and item IDs stable once students start recording progress.
`.trim(),
  plannedChapters: [
    {
      id: 'ch00',
      num: 0,
      title: 'Spaced Repetition & Active Recall',
      sourceLabel: 'Lecture 0',
      description: 'Sample authored chapter demonstrating sections, LaTeX, flashcards, quiz, and exercises.',
    },
    {
      id: 'ch01',
      num: 1,
      title: 'Queued Chapter Example',
      sourceLabel: 'Lecture 1',
      description: 'Shows how upcoming chapters appear as queued before being authored mid-term.',
    },
  ],
  chapters: [ch00],
};
