import type { StudyPersistedState } from '../store/state';
import { exerciseKey, quizKey } from '../store/state';
import type { CourseMeta } from '../types/course';
import { chapterMastery, isOpenError, levelLabel } from './mastery';

/**
 * Generates a single self-contained Markdown synthesis pack for a course, bundling:
 * - an AI prompt tailored to the student's live progress and difficulties
 * - course & exam metadata (plus professor advice and formula sheet if present)
 * - per-chapter mastery table, open quiz errors, and failed/assisted exercises
 * - the student's own notes and highlights
 * - a structured digest of every chapter (summaries, section key points, glossary)
 *
 * Bundling everything into ONE file avoids the 10-file attachment cap found on most web AI chats.
 */
export function buildCourseSynthesisMarkdown(
  course: CourseMeta,
  state: StudyPersistedState,
  now = Date.now()
): string {
  const lines: string[] = [];

  lines.push(
    `# Personalized Exam Synthesis Pack — ${course.code}: ${course.title}`,
    '',
    '## AI Instructions (read this first)',
    '',
    'Using **only** the course pack below, produce a concise, high-rigor, exam-ready synthesis tailored specifically to my current mastery, observed mistakes, notes, and highlights:',
    '',
    '1. **Course Map (1 page):** Explain how all chapters connect and highlight the highest-weight exam themes.',
    '2. **Priority Gaps & Misconceptions:** Focus deeply on chapters marked `WEAK`, `FRAGILE`, or `DIFFICULT`, directly addressing every open quiz mistake and failed/assisted exercise listed below.',
    '3. **Consolidated Reference:** Group key definitions, formulas, algorithms, tradeoffs, and classic exam traps (including anything I highlighted or noted).',
    '4. **48-Hour Final Checklist:** Give a concrete, ordered revision checklist prioritized by impact on the exam.',
    '',
    '> **Rigor rule:** Never invent formulas, constants, or facts absent from this pack. Explicitly label any intuition or example you add outside the pack as `[Beyond slides]`.',
    '',
    '---',
    '',
    '## Course & Exam Metadata',
    '',
    `- **Course:** ${course.code} — ${course.title}`,
    `- **Professor:** ${course.professor}`,
    `- **Exam date:** ${course.exam.dateLabel} (${course.exam.timeLabel})`,
    `- **Duration / Format:** ${course.exam.durationLabel} · ${course.exam.format}`,
    `- **Room:** ${course.exam.room}`,
    `- **Conditions:** ${course.exam.conditions}`,
    `- **Weighting:** ${course.exam.weightSummary}`,
    `- **Generated:** ${new Date(now).toISOString().slice(0, 10)}`,
    ''
  );

  if (course.professorAdviceMarkdown.trim()) {
    lines.push('### Professor Advice & Grading Notes', '', course.professorAdviceMarkdown.trim(), '');
  }

  if (course.formulaSheetMarkdown?.trim()) {
    lines.push('### Formula Sheet', '', course.formulaSheetMarkdown.trim(), '');
  }

  // Mastery & difficulties table
  lines.push(
    '---',
    '',
    '## Live Mastery & Observed Difficulties',
    '',
    '| Ch | Title | Level | Status | Quiz Acc. | Open Errors | Failed Ex. | Self-Rating |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |'
  );

  for (const ch of course.chapters) {
    const m = chapterMastery(ch, state, now);
    const lbl = levelLabel(m).label.toUpperCase() + (m.difficult ? ' (DIFFICULT)' : '');
    const safeTitle = ch.title.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    lines.push(
      `| ${String(ch.num).padStart(2, '0')} | ${safeTitle} | ${m.level}% | ${lbl} | ${m.quizAccuracy !== undefined ? `${m.quizAccuracy}%` : '—'} | ${m.openErrors} | ${m.failedExercises} | ${m.rating !== undefined ? `${m.rating}%` : '—'} |`
    );
  }
  lines.push('');

  // Open quiz errors & failed/assisted exercises
  const openQuizLines: string[] = [];
  const weakExLines: string[] = [];
  for (const ch of course.chapters) {
    for (const q of ch.quiz) {
      const res = state.quizResults[quizKey(course.id, ch.id, q.id)];
      if (isOpenError(res)) {
        openQuizLines.push(`- **[Ch ${String(ch.num).padStart(2, '0')}]** ${q.q}\n  - *Explanation:* ${q.explain}`);
      }
    }
    for (const ex of ch.exercises) {
      const g = state.exerciseGrades[exerciseKey(course.id, ch.id, ex.id)];
      if (g && (g.grade === 'failed' || g.grade === 'help')) {
        weakExLines.push(`- **[Ch ${String(ch.num).padStart(2, '0')}]** ${ex.title} (*${g.grade === 'failed' ? 'Failed' : 'Solved with help'}*)`);
      }
    }
  }

  if (openQuizLines.length || weakExLines.length) {
    lines.push('### Open Quiz Mistakes & Weak Exercises', '');
    if (openQuizLines.length) {
      lines.push('#### Quiz items to reinforce', '', ...openQuizLines, '');
    }
    if (weakExLines.length) {
      lines.push('#### Exercises needing another pass', '', ...weakExLines, '');
    }
  }

  // Personal notes & highlights
  const noteLines: string[] = [];
  for (const ch of course.chapters) {
    const note = state.chapterNotes[`${course.id}:${ch.id}`];
    if (note?.text?.trim()) {
      noteLines.push(`#### Ch ${String(ch.num).padStart(2, '0')} — ${ch.title}`, '', note.text.trim(), '');
    }
  }

  const highlightPrefix = `${course.id}:`;
  const highlightLines: string[] = [];
  for (const [key, h] of Object.entries(state.highlights)) {
    if (!key.startsWith(highlightPrefix)) continue;
    const chId = key.split(':')[1] ?? '';
    const ch = course.chapters.find((c) => c.id === chId);
    const label = ch ? `Ch ${String(ch.num).padStart(2, '0')}` : chId;
    const notePart = h.note?.trim() ? ` — *Note:* ${h.note.trim()}` : '';
    highlightLines.push(`- **[${label}]** “${h.quote.trim()}”${notePart}`);
  }

  if (noteLines.length || highlightLines.length) {
    lines.push('---', '', "## Student's Personal Notes & Highlights", '');
    if (noteLines.length) lines.push(...noteLines);
    if (highlightLines.length) lines.push('#### Highlighted passages', '', ...highlightLines, '');
  }

  // Structured course digest (compact, single-file)
  lines.push('---', '', '## Course Content Digest', '');
  for (const ch of course.chapters) {
    lines.push(`### Ch ${String(ch.num).padStart(2, '0')} — ${ch.title}`, '');
    if (ch.sources.length) lines.push(`*Sources:* ${ch.sources.join(', ')}`, '');
    if (ch.summary.trim()) lines.push(ch.summary.trim(), '');
    if (ch.sections.length) {
      lines.push('**Sections & key points:**');
      for (const s of ch.sections) {
        lines.push(`- **${s.title}**`);
        for (const kp of s.keyPoints ?? []) {
          lines.push(`  - ${kp}`);
        }
      }
      lines.push('');
    }
    // A chapter the student typed is short, and nothing else holds it: all of it goes
    if (ch.handWritten) {
      for (const s of ch.sections) lines.push(s.markdown, '');
      const pairs = [
        ...ch.flashcards.map((c) => `- ${c.q} :: ${c.a}`),
        ...ch.quiz.map((q) => `- ${q.q} :: ${String(q.answer)}`),
        ...ch.exercises.map((x) => `- ${x.statement} :: ${x.solution}`),
      ];
      if (pairs.length) lines.push('**Cards, questions and exercises:**', ...pairs, '');
    }
    if (ch.glossary.length) {
      lines.push('**Glossary:**');
      for (const g of ch.glossary) {
        lines.push(`- **${g.term}**: ${g.def}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function downloadSynthesisPack(course: CourseMeta, state: StudyPersistedState): void {
  const md = buildCourseSynthesisMarkdown(course, state);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${course.id}-synthesis-pack-${new Date().toISOString().slice(0, 10)}.md`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
