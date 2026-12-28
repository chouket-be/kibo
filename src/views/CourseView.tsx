import { BookOpen, ChevronDown, Download, FileText, Layers, ScrollText } from 'lucide-react';
import { RichContent } from '../components/RichContent';
import { courseProfSims, LABS } from '../data/labs';
import { fmt, useI18n } from '../i18n';
import { simulatorsFor } from '../simulators/registry';
import { useCourseCatalog } from '../store/courseStore';
import { useStudyStore } from '../store/useStudyStore';
import { CourseMeta } from '../types/course';
import { usePlan } from '../store/usePlan';
import { formatCountdown, known } from '../utils/examTime';
import { levelLabel } from '../utils/mastery';
import { routeToHash } from '../utils/router';
import { downloadSynthesisPack } from '../utils/synthesisExport';

interface CourseViewProps {
  course: CourseMeta;
  onOpenFormula: () => void;
}

export function CourseView({ course, onOpenFormula }: CourseViewProps) {
  const { t } = useI18n();
  const { state, getCourseStats, getChapterStats } = useStudyStore();
  const { isCustom } = useCourseCatalog();
  const plan = usePlan();
  const stats = getCourseStats(course);
  const { exam } = course;
  const examLine = [exam.dateLabel, exam.timeLabel, exam.room].map(known).filter(Boolean).join(' · ') || t.common.tba;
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

  const num = (id: string) => course.chapters.find((c) => c.id === id)?.num ?? 0;
  const tools = [
    ...course.chapters.flatMap((chapter) => simulatorsFor(chapter).map((s) => ({
      key: `${chapter.id}-${s.id}`, title: s.title, note: s.description,
      kind: t.course.kindSimulator, ch: chapter.id, tab: 'sims' as const,
    }))),
    ...Object.entries(courseProfSims(course.id)).flatMap(([ch, list]) =>
      list.map(([id, title]) => ({ key: `${ch}-${id}`, title, note: fmt(t.course.externalSimNote, { code: course.code }), kind: t.course.kindProfessor, ch, tab: 'sims' as const }))
    ),
    ...LABS.filter((l) => l.courseId === course.id).map((l) => ({ key: l.id, title: l.title, note: l.goal, kind: t.course.kindNotebook, ch: l.chapterId, tab: 'labs' as const })),
  ]
    .sort((a, b) => num(a.ch) - num(b.ch));

  return (
    <div data-course={course.id}>
      <header className="course-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <span className="course-code-pill">{course.code}</span>
          <span className="muted" style={{ fontSize: '0.88rem' }}>
            {known(course.professor)}
          </span>
          <span className="status-tag accent" style={{ marginLeft: 'auto' }}>
            {formatCountdown(course.exam.dateIso, new Date(), countdownLabels)}
          </span>
        </div>

        <div className="desk-title-row">
          <h1 className="page-title">{course.title}</h1>
          {isCustom && <a className="desk-link" href={routeToHash({ name: 'course-edit', courseId: course.id })}>{t.courseForm.edit}</a>}
        </div>

        <p className="course-meta-line">
          {examLine}
        </p>

        <details className="desk-details">
          <summary>
            <span>{t.course.examDetails}</span>
            <ChevronDown size={15} className="muted" />
          </summary>
          <div className="desk-details-body">
            {examFacts.map((x) => <span key={x}>{x}</span>)}
          </div>
        </details>

        {/* Segmented readiness bar */}
        <div style={{ marginTop: 18 }}>
          {course.chapters.length > 0 && (
            <div className="course-metric-line" style={{ marginBottom: 6 }}>
              <span>{fmt(t.chapter.progressPct, { pct: stats.pct })}</span>
              <span className="muted mono">{stats.authoredCount}/{stats.plannedCount}</span>
            </div>
          )}
          <div className="segmented-bar" aria-label={t.course.segmentsAria}>
            {course.plannedChapters.map((pc) => {
              const ch = course.chapters.find((c) => c.id === pc.id);
              const chPct = ch ? getChapterStats(ch).pct : 0;
              const own = ch ? undefined : ownLevel(pc.id);
              if (own) {
                const { label, cls } = levelLabel(own, t.mastery);
                return <span key={pc.id} title={`${String(pc.num).padStart(2, '0')}. ${pc.title} (${label})`} className={`seg lv-${cls || 'none'}`} />;
              }
              return (
                <span
                  key={pc.id}
                  title={`${String(pc.num).padStart(2, '0')}. ${pc.title}${ch ? ` (${chPct}%)` : ` (${t.common.queued})`}`}
                  className={`seg ${chPct >= 85 ? 'lv-solid' : ch ? 'lv-fragile' : ''}`}
                />
              );
            })}
          </div>
        </div>

        {!course.chapters.length && (
          <a href="#/import" className="desk-link">{t.course.prepareWithAgent}</a>
        )}
        {course.chapters.length > 0 && <div className="quick-actions">
          <a
            href={routeToHash({ name: 'course-exam', courseId: course.id })}
            className="btn"
          >
            <FileText size={15} />
            {t.course.mockExam}
          </a>
          <a
            href={routeToHash({ name: 'course-flashcards', courseId: course.id })}
            className="btn btn-plain"
          >
            <Layers size={15} />
            {fmt(t.course.courseFlashcards, { n: stats.cardsTotal })}
          </a>
          <button
            type="button"
            className="btn btn-plain"
            onClick={() => downloadSynthesisPack(course, state)}
            title={t.course.synthesisPackTitle}
          >
            <Download size={15} />
            {t.course.synthesisPack}
          </button>
          <a
            href={routeToHash({ name: 'course-glossary', courseId: course.id })}
            className="btn btn-plain"
          >
            <BookOpen size={15} />
            {t.course.courseGlossary}
          </a>
          {course.formulaSheetMarkdown && (
            <button type="button" className="btn btn-plain" onClick={onOpenFormula}>
              <ScrollText size={15} />
              {t.common.formulaSheetKey}
            </button>
          )}
        </div>}
      </header>

      {course.professorAdviceMarkdown.trim() && <details className="advice-disclosure">
        <summary>
          <span>{t.course.professorGuidance}</span>
          <ChevronDown size={16} className="muted" />
        </summary>
        <div className="advice-body">
          <RichContent markdown={course.professorAdviceMarkdown} />
        </div>
      </details>}

      <section>
        <h2 className="section-heading">{t.course.syllabus}</h2>
        <div className="syllabus">
          {course.plannedChapters.map((pc) => {
            const authored = course.chapters.find((ch) => ch.id === pc.id);
            if (authored) {
              const st = getChapterStats(authored);
              return (
                <a
                  key={pc.id}
                  href={routeToHash({
                    name: 'chapter',
                    courseId: course.id,
                    chapterId: pc.id,
                    tab: 'study',
                  })}
                  className="syllabus-row authored"
                >
                  <div className="syllabus-num">{String(pc.num).padStart(2, '0')}</div>
                  <div>
                    <div className="syllabus-title">{pc.title}</div>
                    <div className="syllabus-source">{pc.sourceLabel}</div>
                  </div>
                  <div className="syllabus-counts">
                    {fmt(t.course.chapterCounts, { sec: st.sectionsTotal, q: st.quizTotal, ex: st.exercisesTotal })}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span className={`status-tag ${st.pct >= 85 ? 'ok' : 'accent'}`}>{st.pct}%</span>
                  </div>
                </a>
              );
            }

            const own = ownLevel(pc.id);
            if (own) {
              const { label, cls } = levelLabel(own, t.mastery);
              return (
                <div key={pc.id} className="syllabus-row planned">
                  <div className="syllabus-num">{String(pc.num).padStart(2, '0')}</div>
                  <div className="syllabus-title">{pc.title}</div>
                  <div className="syllabus-counts" />
                  <div style={{ textAlign: 'right' }}>
                    <span className={`status-tag ${cls}`}>{label}</span>
                  </div>
                </div>
              );
            }

            return (
              <div key={pc.id} className="syllabus-row planned">
                <div className="syllabus-num">{String(pc.num).padStart(2, '0')}</div>
                <div>
                  <div className="syllabus-title">{pc.title}</div>
                  <div className="syllabus-source">{pc.sourceLabel}</div>
                </div>
                <div className="syllabus-counts">{pc.description.slice(0, 32)}…</div>
                <div style={{ textAlign: 'right' }}>
                  <span className="status-tag">{t.common.queuedTitle}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {tools.length > 0 && <section style={{ marginTop: 32 }}>
        <h2 className="section-heading">{t.course.simsAndLabs}</h2>
        <div className="syllabus">
          {tools.map((x) => (
            <a key={x.key} className="syllabus-row authored" href={routeToHash({ name: 'chapter', courseId: course.id, chapterId: x.ch, tab: x.tab })}>
              <div className="syllabus-num">{String(num(x.ch)).padStart(2, '0')}</div>
              <div>
                <div className="syllabus-title">{x.title}</div>
                <div className="syllabus-source">{x.note}</div>
              </div>
              <div className="syllabus-counts" />
              <div style={{ textAlign: 'right' }}>
                <span className="status-tag">{x.kind}</span>
              </div>
            </a>
          ))}
        </div>
      </section>}
    </div>
  );
}
