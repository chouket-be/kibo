import { Difficulty } from './Difficulty';
import { Chip, Glyph, PageHeader, type ChipTone, type GlyphName, type StatusName } from '../components/Tiwi';
import { PdfButton } from '../components/PdfButton';
import { RichContent } from '../components/RichContent';
import { post } from '../engine/api';
import { chapterPaper, printDocument } from '../utils/printDocument';
import { courseProfSims, LABS } from '../data/labs';
import { fmt, useI18n } from '../i18n';
import { simulatorsFor } from '../simulators/registry';
import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import { CourseMeta } from '../types/course';
import { usePlan } from '../store/usePlan';
import { isExamPast } from '../utils/examStatus';
import { formatCountdown, formatExamDate, known } from '../utils/examTime';
import { levelLabel } from '../utils/mastery';
import { prepareHref } from '../utils/prepareHref';
import { routeToHash } from '../utils/router';
import { downloadSynthesisPack } from '../utils/synthesisExport';

/** Chip of a mastery level, by the class `levelLabel` gives it. */
const LEVEL_CHIP: Record<string, [ChipTone, StatusName]> = {
  '': ['muted', 'todo'],
  ok: ['ok', 'mastered'],
  accent: ['info', 'progress'],
  warn: ['warn', 'revisit'],
  bad: ['err', 'error'],
};

interface CourseViewProps {
  course: CourseMeta;
  onOpenFormula: () => void;
}

export function CourseView({ course, onOpenFormula }: CourseViewProps) {
  const { t, lang } = useI18n();
  const { state, getCourseStats, getChapterStats } = useStudyStore();
  const { isCustom, isEngineCourse, engine } = useCourseCatalog();
  /** The student's own course: its chapters can be typed here. */
  const writtenHere = isCustom && !isEngineCourse(course.id);
  const plan = usePlan();
  const stats = getCourseStats(course);
  const { exam } = course;
  const examLine = [formatExamDate(exam, lang), known(exam.timeLabel), known(exam.room)].filter(Boolean).join(' · ');
  const format = exam.format === 'Oral' ? t.courseForm.oral : t.courseForm.written;
  const examFacts = [
    known(course.professor),
    [known(exam.durationLabel) ? `${format} (${exam.durationLabel})` : format, known(exam.conditions)].filter(Boolean).join(' · '),
    known(exam.weightSummary),
  ].filter(Boolean);
  /** Level of a chapter the student added without content; undefined for a chapter queued for an agent. */
  const ownLevel = (id: string) => plan.chapters.find((x) => x.courseId === course.id && x.chapter.id === id)?.mastery;
  const countdownLabels = {
    tba: t.common.tba,
    daysLeft: t.common.daysLeft,
    tomorrow: t.common.tomorrow,
    today: t.common.today,
    done: t.common.done,
  };

  /** Each chapter as it is read: a restyled one comes from the engine. */
  const wholeCourse = async () => {
    const restyled = engine.present && isEngineCourse(course.id);
    const chapters = [];
    for (const ch of course.chapters) {
      const view = restyled && !ch.handWritten ? await post<{ sections: Record<string, string> | null }>('/api/style', { courseId: course.id, chapterId: ch.id }) : null;
      chapters.push(chapterPaper(course, ch, view?.sections, t.common.chapterShort));
    }
    return printDocument(chapters, lang, t.paper, { formulas: course.formulaSheetMarkdown });
  };

  const num = (id: string) => course.chapters.find((c) => c.id === id)?.num ?? 0;
  const tools = [
    ...course.chapters.flatMap((chapter) => simulatorsFor(chapter).map((s) => ({
      key: `${chapter.id}-${s.id}`, title: s.title, note: s.description, glyph: 'simulator' as GlyphName,
      kind: t.course.kindSimulator, ch: chapter.id, tab: 'sims' as const,
    }))),
    ...Object.entries(courseProfSims(course.id)).flatMap(([ch, list]) =>
      list.map(([id, title]) => ({ key: `${ch}-${id}`, title, note: fmt(t.course.externalSimNote, { code: course.code }), glyph: 'simulator' as GlyphName, kind: t.course.kindProfessor, ch, tab: 'sims' as const }))
    ),
    ...LABS.filter((l) => l.courseId === course.id).map((l) => ({ key: l.id, title: l.title, note: l.goal, glyph: 'lab' as GlyphName, kind: t.course.kindNotebook, ch: l.chapterId, tab: 'labs' as const })),
  ]
    .sort((a, b) => num(a.ch) - num(b.ch));

  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <>
      <PageHeader
        title={course.title}
        lead={[course.code !== course.title && course.code, isExamPast(course, new Date()) ? t.common.done : formatCountdown(course.exam.dateIso, new Date(), countdownLabels), examLine].filter(Boolean).join(' · ')}
        actions={
          engine.present && isEngineCourse(course.id) ? (
            <a className="kb-link kb-tap" href={routeToHash({ name: 'course-setup', setupId: course.id })}>
              <Glyph name="settings" />
              <span>{t.setup.manage}</span>
            </a>
          ) : (
            isCustom && !isEngineCourse(course.id) && (
              <a className="kb-link kb-tap" href={routeToHash({ name: 'course-edit', courseId: course.id })}>
                <Glyph name="settings" />
                <span>{t.courseForm.edit}</span>
              </a>
            )
          )
        }
      />

      <section className="tiwi-card">
        {course.chapters.length > 0 && (
          <div className="kb-row kb-split kb-caption">
            <span>{fmt(t.chapter.progressPct, { pct: stats.pct })}</span>
            <span>{fmt(t.course.authoredProgress, { written: stats.authoredCount, total: stats.plannedCount })}</span>
          </div>
        )}
        <div className="tiwi-segments" role="img" aria-label={t.course.segmentsAria}>
          {course.plannedChapters.map((pc) => {
            const ch = course.chapters.find((c) => c.id === pc.id);
            const chPct = ch ? getChapterStats(ch).pct : 0;
            const own = ch ? undefined : ownLevel(pc.id);
            if (own) {
              const { label, cls } = levelLabel(own, t.mastery);
              const state = cls === 'ok' || cls === 'accent' ? 'mastered' : cls === 'warn' ? 'fragile' : cls === 'bad' ? 'weak' : undefined;
              return <i key={pc.id} title={`${pad(pc.num)}. ${pc.title} (${label})`} data-state={state} />;
            }
            return (
              <i
                key={pc.id}
                title={`${pad(pc.num)}. ${pc.title}${ch ? ` (${chPct}%)` : ` (${t.common.queued})`}`}
                data-state={chPct >= 85 ? 'mastered' : chPct > 0 ? 'fragile' : undefined}
              />
            );
          })}
        </div>

        {!course.chapters.length && (
          <div>
            <a href={prepareHref(course, writtenHere)} className="tiwi-btn tiwi-btn-primary">
              <Glyph name={writtenHere ? 'notes' : 'assistant'} />
              <span>{writtenHere ? t.course.writeFirst : t.course.prepareWithAgent}</span>
            </a>
          </div>
        )}
        {course.chapters.length > 0 && (
          <div className="kb-row">
            <a href={routeToHash({ name: 'course-exam', courseId: course.id })} className="tiwi-btn tiwi-btn-primary">
              <Glyph name="mock-exam" />
              {t.course.mockExam}
            </a>
            <a href={routeToHash({ name: 'course-flashcards', courseId: course.id })} className="tiwi-btn">
              <Glyph name="flashcards" />
              {fmt(t.course.courseFlashcards, { n: stats.cardsTotal })}
            </a>
            <a href={routeToHash({ name: 'course-glossary', courseId: course.id })} className="tiwi-btn">
              <Glyph name="glossary" />
              {t.course.courseGlossary}
            </a>
            {course.formulaSheetMarkdown && (
              <button type="button" className="tiwi-btn" onClick={onOpenFormula}>
                <Glyph name="formulas" />
                {t.common.formulaSheetKey}
              </button>
            )}
            <button
              type="button"
              className="tiwi-btn"
              onClick={() => downloadSynthesisPack(course, state)}
              title={t.course.synthesisPackTitle}
            >
              <Glyph name="sheet" />
              {t.course.synthesisPack}
            </button>
            <PdfButton name={`${course.code} - ${course.title}`} label={t.paper.course} className="tiwi-btn" icon={<Glyph name="sheet" />} build={wholeCourse} />
          </div>
        )}
      </section>

      {course.chapters.length > 0 && <Difficulty course={course} />}

      <details className="tiwi-disclosure">
        <summary>{t.course.examDetails}</summary>
        <div className="kb-stack">
          {examFacts.map((x) => <span key={x}>{x}</span>)}
        </div>
      </details>

      {course.professorAdviceMarkdown.trim() && (
        <details className="tiwi-disclosure">
          <summary>{t.course.professorGuidance}</summary>
          <div>
            <RichContent markdown={course.professorAdviceMarkdown} />
          </div>
        </details>
      )}

      <section className="kb-stack">
        <h2 className="kb-heading kb-row">
          <Glyph name="syllabus" />
          <span>{t.course.syllabus}</span>
        </h2>
        <ul className="tiwi-course-list">
          {course.plannedChapters.map((pc) => {
            const authored = course.chapters.find((ch) => ch.id === pc.id);
            if (authored) {
              const st = getChapterStats(authored);
              const [tone, icon] = LEVEL_CHIP[st.pct >= 85 ? 'ok' : st.pct > 0 ? 'accent' : ''];
              return (
                <li key={pc.id} className="tiwi-entry">
                  <span className="tiwi-entry-num">{pad(pc.num)}</span>
                  <div className="tiwi-entry-body">
                    <a className="tiwi-entry-link" href={routeToHash({ name: 'chapter', courseId: course.id, chapterId: pc.id, tab: 'study' })}>
                      {pc.title}
                    </a>
                    <span className="kb-caption">
                      {[pc.sourceLabel, fmt(t.course.chapterCounts, { sec: st.sectionsTotal, q: st.quizTotal, ex: st.exercisesTotal })].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <div className="tiwi-entry-actions">
                    <Chip tone={tone} icon={icon}>{st.pct}%</Chip>
                  </div>
                </li>
              );
            }

            const own = ownLevel(pc.id);
            const level = own ? levelLabel(own, t.mastery) : null;
            const [tone, icon] = LEVEL_CHIP[level?.cls ?? ''];
            return (
              <li key={pc.id} className="tiwi-entry">
                <span className="tiwi-entry-num">{pad(pc.num)}</span>
                <div className="tiwi-entry-body">
                  <strong>{pc.title}</strong>
                  {!level && <span className="kb-caption">{[pc.sourceLabel, pc.description && `${pc.description.slice(0, 32)}…`].filter(Boolean).join(' · ')}</span>}
                </div>
                <div className="tiwi-entry-actions">
                  <Chip tone={tone} icon={icon}>{level?.label ?? t.common.queuedTitle}</Chip>
                  {(writtenHere || isEngineCourse(course.id)) && (
                    <a className="kb-link kb-tap" href={routeToHash({ name: 'chapter', courseId: course.id, chapterId: pc.id, tab: 'study' })}>{t.web.write}</a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {tools.length > 0 && (
        <section className="kb-stack">
          <h2 className="kb-heading">{t.course.simsAndLabs}</h2>
          <ul className="tiwi-course-list">
            {tools.map((x) => (
              <li key={x.key} className="tiwi-entry">
                <Glyph name={x.glyph} />
                <div className="tiwi-entry-body">
                  <a className="tiwi-entry-link" href={routeToHash({ name: 'chapter', courseId: course.id, chapterId: x.ch, tab: x.tab })}>
                    {x.title}
                  </a>
                  <span className="kb-caption">{x.note}</span>
                </div>
                <span className="kb-caption">{pad(num(x.ch))} · {x.kind}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
