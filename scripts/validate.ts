import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CHAPTERS, COURSES } from '../src/data';
import { LABS, PROF_SIMS } from '../src/data/labs';
import { FIGURES, figuresFor, placeFigures } from '../src/figures';
import { fitIssues } from '../src/figures/draw';
import { SIMULATOR_IDS, SIMULATORS } from '../src/simulators/registry';
import { TERM_CONFIG } from '../src/term.config';
import { buildPlan } from '../src/utils/planner';
import { checkStandalone } from '../src/utils/standalone';
import { checkSectionRefs } from '../src/utils/sectionQuestions';
import { addDays, enumerateDates, lessonKey } from '../src/utils/scheduleEngine';

function checkMathBalance(text: string, label: string, errors: string[]) {
  // Strip fenced code blocks and inline code spans before counting $
  const cleaned = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]+`/g, '');
  const displayMatches = cleaned.match(/\$\$/g) ?? [];
  if (displayMatches.length % 2 !== 0) {
    errors.push(`[${label}] Unbalanced $$ display math delimiters (${displayMatches.length} occurrences)`);
  }
  const withoutDisplay = cleaned.replace(/\$\$/g, '');
  // Ignore escaped \$
  const inlineMatches = withoutDisplay.match(/(?<!\\)\$/g) ?? [];
  if (inlineMatches.length % 2 !== 0) {
    errors.push(`[${label}] Unbalanced $ inline math delimiters (${inlineMatches.length} occurrences)`);
  }
}

function assertUnique(ids: string[], label: string, errors: string[]) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (!id || !id.trim()) errors.push(`[${label}] Empty ID detected`);
    if (seen.has(id)) errors.push(`[${label}] Duplicate ID: "${id}"`);
    seen.add(id);
  }
}

function main() {
  const errors: string[] = [];
  const simSet = new Set(SIMULATOR_IDS);

  for (const course of COURSES) {
    checkStandalone(course, course.id, errors);
    if (course.formulaSheetMarkdown) {
      checkMathBalance(course.formulaSheetMarkdown, `${course.id}:formulaSheet`, errors);
    }
    checkMathBalance(course.professorAdviceMarkdown, `${course.id}:professorAdvice`, errors);
    assertUnique(
      course.plannedChapters.map((c) => c.id),
      `${course.id}:plannedChapters`,
      errors
    );
    assertUnique(
      course.chapters.map((c) => c.id),
      `${course.id}:chapters`,
      errors
    );
  }

  for (const ch of ALL_CHAPTERS) {
    const prefix = `${ch.courseId}/${ch.id}`;

    assertUnique(
      ch.sections.map((s) => s.id),
      `${prefix}:sections`,
      errors
    );
    assertUnique(
      ch.glossary.map((g) => g.id),
      `${prefix}:glossary`,
      errors
    );
    assertUnique(
      ch.flashcards.map((f) => f.id),
      `${prefix}:flashcards`,
      errors
    );
    assertUnique(
      ch.quiz.map((q) => q.id),
      `${prefix}:quiz`,
      errors
    );
    assertUnique(
      ch.exercises.map((e) => e.id),
      `${prefix}:exercises`,
      errors
    );
    checkSectionRefs(ch, prefix, errors);

    for (const s of ch.sections) {
      if (!s.markdown.trim()) errors.push(`[${prefix}:section:${s.id}] Empty markdown`);
      checkMathBalance(s.markdown, `${prefix}:section:${s.id}`, errors);
    }

    for (const g of ch.glossary) {
      if (!g.term.trim() || !g.def.trim()) errors.push(`[${prefix}:glossary:${g.id}] Empty term or def`);
      checkMathBalance(g.def, `${prefix}:glossary:${g.id}`, errors);
    }

    for (const f of ch.flashcards) {
      if (!f.q.trim() || !f.a.trim()) errors.push(`[${prefix}:flashcard:${f.id}] Empty prompt or answer`);
      checkMathBalance(f.q, `${prefix}:flashcard:${f.id}:q`, errors);
      checkMathBalance(f.a, `${prefix}:flashcard:${f.id}:a`, errors);
    }

    for (const q of ch.quiz) {
      if (!q.q.trim()) errors.push(`[${prefix}:quiz:${q.id}] Empty question`);
      if (!q.explain.trim()) errors.push(`[${prefix}:quiz:${q.id}] Empty explanation`);
      checkMathBalance(q.q, `${prefix}:quiz:${q.id}:q`, errors);
      checkMathBalance(q.explain, `${prefix}:quiz:${q.id}:explain`, errors);
      if (q.type === 'mcq') {
        if (q.options.length < 2) errors.push(`[${prefix}:quiz:${q.id}] MCQ needs >= 2 options`);
        const indices = Array.isArray(q.answer) ? q.answer : [q.answer];
        if (!indices.length) errors.push(`[${prefix}:quiz:${q.id}] MCQ answer array is empty`);
        for (const idx of indices) {
          if (!Number.isInteger(idx) || idx < 0 || idx >= q.options.length) {
            errors.push(`[${prefix}:quiz:${q.id}] MCQ answer index ${idx} out of range [0..${q.options.length - 1}]`);
          }
        }
      } else if (q.type === 'short') {
        if (!q.answer.trim()) errors.push(`[${prefix}:quiz:${q.id}] Short answer model text is empty`);
        checkMathBalance(q.answer, `${prefix}:quiz:${q.id}:answer`, errors);
      }
    }

    for (const ex of ch.exercises) {
      if (!ex.statement.trim() || !ex.solution.trim()) {
        errors.push(`[${prefix}:exercise:${ex.id}] Empty statement or solution`);
      }
      checkMathBalance(ex.statement, `${prefix}:exercise:${ex.id}:statement`, errors);
      checkMathBalance(ex.solution, `${prefix}:exercise:${ex.id}:solution`, errors);
    }

    for (const simId of ch.simulatorIds ?? []) {
      if (!simSet.has(simId)) {
        errors.push(`[${prefix}] Unknown simulatorId "${simId}"`);
      }
    }
  }

  // Figures: known section, heading or block found, text inside its box, known simulator
  for (const course of COURSES) {
    const sections = new Set(course.chapters.flatMap((ch) => ch.sections.map((s) => `${ch.id}/${s.id}`)));
    for (const f of FIGURES[course.id] ?? []) {
      if (!sections.has(f.key)) errors.push(`[figure:${course.id}] Unknown section "${f.key}"`);
      if (f.sim && !simSet.has(f.sim)) errors.push(`[figure:${course.id}/${f.key}] Unknown simulator "${f.sim}"`);
      if (/NaN|undefined|Infinity,/.test(f.svg)) errors.push(`[figure:${course.id}/${f.key}] Invalid number in the drawing`);
    }
    for (const ch of course.chapters) {
      for (const s of ch.sections) {
        for (const f of placeFigures(s.markdown, figuresFor(course.id, ch.id, s.id)).missing) {
          errors.push(`[figure:${course.id}/${f.key}] Anchor not found: "${f.drop ?? f.at}"`);
        }
      }
    }
  }
  for (const issue of fitIssues) errors.push(`[figure] ${issue}`);

  // Simulators and labs: known chapters, files present
  assertUnique(SIMULATOR_IDS, 'simulators', errors);
  const chapterKeys = new Set(ALL_CHAPTERS.map((ch) => `${ch.courseId}/${ch.id}`));
  for (const s of SIMULATORS) {
    for (const c of s.chapters ?? []) if (!chapterKeys.has(`${s.courseId}/${c}`)) errors.push(`[simulator:${s.id}] Unknown chapter "${c}"`);
  }
  const pub = join(dirname(fileURLToPath(import.meta.url)), '../public');
  for (const lab of LABS) {
    if (!chapterKeys.has(`${lab.courseId}/${lab.chapterId}`)) errors.push(`[lab:${lab.id}] Unknown chapter "${lab.chapterId}"`);
    for (const file of [`${lab.id}.json`, `${lab.id}.ipynb`]) {
      if (file && !existsSync(join(pub, 'labs', file))) errors.push(`[lab:${lab.id}] Missing file "${file}"`);
    }
  }
  for (const [courseId, byChapter] of Object.entries(PROF_SIMS)) {
    for (const [ch, sims] of Object.entries(byChapter)) {
      if (!chapterKeys.has(`${courseId}/${ch}`)) errors.push(`[prof-sims] Unknown chapter "${courseId}/${ch}"`);
      for (const [id] of sims) if (!existsSync(join(pub, 'cnp3', `${id}.html`))) errors.push(`[prof-sims] Missing file "${id}.html"`);
    }
  }

  // Schedule engine invariants
  const expectedDays = enumerateDates(TERM_CONFIG.period.start, TERM_CONFIG.period.end).length;
  const planNow = +new Date(`${addDays(TERM_CONFIG.period.start, -1)}T20:00:00`);
  const basePlan = buildPlan(
    COURSES,
    { readSections: {}, quizResults: {}, exercisesDone: {}, exerciseGrades: {}, sm2Cards: {}, dayFeedbacks: {}, activity: {}, dayPlans: {}, dayModes: {}, pins: {} },
    planNow
  ).days;
  if (basePlan.length !== expectedDays) {
    errors.push(`[schedule] Expected ${expectedDays} days (${TERM_CONFIG.period.start}..${TERM_CONFIG.period.end}), got ${basePlan.length}`);
  }

  const examDates: Record<string, string> = Object.fromEntries(
    COURSES.filter((c) => /^\d{4}-\d{2}-\d{2}/.test(c.exam.dateIso)).map((c) => [c.id, c.exam.dateIso.slice(0, 10)])
  );
  const scheduledKeys = new Set<string>();
  const preset = TERM_CONFIG.schedulePreset ?? 'blocus';

  for (const day of basePlan) {
    if (!day.isExamDay && day.mode === 'normal' && preset === 'blocus') {
      const meals = day.blocks.filter((b) => b.kind === 'meal').length;
      const relaxes = day.blocks.filter((b) => b.kind === 'relax').length;
      const firstStart = day.blocks[0]?.start;
      const lastEnd = day.blocks[day.blocks.length - 1]?.end;
      if (meals !== 3) errors.push(`[schedule:${day.date}] Expected 3 meal breaks, got ${meals}`);
      if (relaxes !== 2) errors.push(`[schedule:${day.date}] Expected 2 relax breaks, got ${relaxes}`);
      if (firstStart !== '10:00' || lastEnd !== '22:00') {
        errors.push(`[schedule:${day.date}] Expected 10:00–22:00 window, got ${firstStart}–${lastEnd}`);
      }
    }
    for (const b of day.blocks) {
      if (b.kind === 'study' && b.courseId && b.chapterId) {
        const examDate = examDates[b.courseId];
        if (examDate && day.date > examDate) {
          errors.push(`[schedule:${day.date}] Scheduled ${b.courseId}/${b.chapterId} after exam date ${examDate}`);
        }
        if (examDate && day.date === examDate && b.purpose !== 'exam-warmup') {
          errors.push(`[schedule:${day.date}] Non-warmup block on exam day for ${b.courseId}`);
        }
        scheduledKeys.add(lessonKey(b.courseId, b.chapterId));
      }
    }
  }

  let totalAuthored = 0;
  for (const c of COURSES) {
    for (const ch of c.chapters) {
      totalAuthored++;
      const k = lessonKey(c.id, ch.id);
      if (!scheduledKeys.has(k)) {
        errors.push(`[schedule] Authored chapter ${k} (${ch.title}) was never scheduled before its exam`);
      }
    }
  }

  // The adaptation to the results is tested in test-planner.ts
  console.log(
    `Validated ${COURSES.length} courses, ${ALL_CHAPTERS.length} authored chapters, ${SIMULATOR_IDS.length} simulators, ${basePlan.length}-day schedule (${totalAuthored}/${totalAuthored} authored chapters covered).`
  );
  if (errors.length) {
    console.error(`Validation failed with ${errors.length} error(s):`);
    for (const e of errors) console.error('  -', e);
    process.exit(1);
  }
  console.log('OK – 0 validation errors.');
}

main();
