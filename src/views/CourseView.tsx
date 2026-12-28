import { BookOpen, ChevronDown, Download, FileText, Layers, ScrollText } from 'lucide-react';
import { RichContent } from '../components/RichContent';
import { courseProfSims, LABS } from '../data/labs';
import { fmt, useI18n } from '../i18n';
import { SIMULATORS } from '../simulators/registry';
import { useStudyStore } from '../store/useStudyStore';
import { CourseMeta } from '../types/course';
import { formatCountdown } from '../utils/examTime';
import { routeToHash } from '../utils/router';
import { downloadSynthesisPack } from '../utils/synthesisExport';

interface CourseViewProps {
  course: CourseMeta;
  onOpenFormula: () => void;
}

export function CourseView({ course, onOpenFormula }: CourseViewProps) {
  const { t } = useI18n();
  const { state, getCourseStats, getChapterStats } = useStudyStore();
  const stats = getCourseStats(course);
  const countdownLabels = {
    tba: t.common.tba,
    daysLeft: t.common.daysLeft,
    tomorrow: t.common.tomorrow,
    today: t.common.today,
    done: t.common.done,
  };

  const num = (id: string) => course.chapters.find((c) => c.id === id)?.num ?? 0;
  const tools = [
    ...SIMULATORS.filter((s) => s.courseId === course.id).map((s) => {
      const ch = s.chapters?.[0] ?? course.chapters.find((c) => c.simulatorIds?.includes(s.id))?.id ?? course.chapters[0]?.id;
      return { key: s.id, title: s.title, note: s.description, kind: t.course.kindSimulator, ch, tab: 'sims' as const };
    }),
    ...Object.entries(courseProfSims(course.id)).flatMap(([ch, list]) =>
      list.map(([id, title]) => ({ key: `${ch}-${id}`, title, note: fmt(t.course.externalSimNote, { code: course.code }), kind: t.course.kindProfessor, ch, tab: 'sims' as const }))
    ),
    ...LABS.filter((l) => l.courseId === course.id).map((l) => ({ key: l.id, title: l.title, note: l.goal, kind: t.course.kindNotebook, ch: l.chapterId, tab: 'labs' as const })),
  ]
    .filter((t): t is typeof t & { ch: string } => Boolean(t.ch))
    .sort((a, b) => num(a.ch) - num(b.ch));

  return (
    <div data-course={course.id}>
      <header className="course-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <span className="course-code-pill">{course.code}</span>
          <span className="muted" style={{ fontSize: '0.88rem' }}>
            {course.professor}
          </span>
          <span className="status-tag accent" style={{ marginLeft: 'auto' }}>
            {formatCountdown(course.exam.dateIso, new Date(), countdownLabels)}
          </span>
        </div>

        <h1 className="page-title">{course.title}</h1>

        <div className="course-facts">
          <div>
            <div className="fact-label">{t.course.examDate}</div>
            <div className="fact-value">{course.exam.dateLabel}</div>
          </div>
          <div>
            <div className="fact-label">{t.course.slotRoom}</div>
            <div className="fact-value">
              {course.exam.timeLabel} · {course.exam.room}
            </div>
          </div>
          <div>
            <div className="fact-label">{t.course.formatConditions}</div>
            <div className="fact-value">
              {course.exam.format} ({course.exam.durationLabel}) · {course.exam.conditions}
            </div>
          </div>
          <div>
            <div className="fact-label">{t.course.weighting}</div>
            <div className="fact-value">{course.exam.weightSummary}</div>
          </div>
        </div>

        {/* Segmented readiness bar */}
        <div style={{ marginTop: 14 }}>
          <div className="course-metric-line" style={{ marginBottom: 6 }}>
            <span>
              {t.course.coveragePrefix} <strong>{stats.authoredCount}</strong> {fmt(t.course.coverageMiddle, { total: stats.plannedCount })}
            </span>
            <span className="mono">
              {fmt(t.course.masteryMeta, { pct: stats.pct, due: stats.cardsDue })}
            </span>
          </div>
          <div className="segmented-bar" aria-label={t.course.segmentsAria}>
            {course.plannedChapters.map((pc) => {
              const ch = course.chapters.find((c) => c.id === pc.id);
              const chPct = ch ? getChapterStats(ch).pct : 0;
              return (
                <span
                  key={pc.id}
                  title={`${String(pc.num).padStart(2, '0')}. ${pc.title}${ch ? ` (${chPct}%)` : ` (${t.common.queued})`}`}
                  className={`seg ${chPct >= 85 ? 'mastered' : ch ? 'authored' : ''}`}
                />
              );
            })}
          </div>
        </div>

        <div className="quick-actions">
          <a
            href={routeToHash({ name: 'course-exam', courseId: course.id })}
            className="btn"
          >
            <FileText size={15} />
            {t.course.mockExam}
          </a>
          <a
            href={routeToHash({ name: 'course-flashcards', courseId: course.id })}
            className="btn btn-secondary"
          >
            <Layers size={15} />
            {fmt(t.course.courseFlashcards, { n: stats.cardsTotal })}
          </a>
          <a
            href={routeToHash({ name: 'course-glossary', courseId: course.id })}
            className="btn btn-secondary"
          >
            <BookOpen size={15} />
            {t.course.courseGlossary}
          </a>
          {course.formulaSheetMarkdown && (
            <button type="button" className="btn btn-secondary" onClick={onOpenFormula}>
              <ScrollText size={15} />
              {t.common.formulaSheetKey}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadSynthesisPack(course, state)}
            title={t.course.synthesisPackTitle}
          >
            <Download size={15} />
            {t.course.synthesisPack}
          </button>
        </div>
      </header>

      <details className="advice-disclosure" open>
        <summary>
          <span>{t.course.professorGuidance}</span>
          <ChevronDown size={16} className="muted" />
        </summary>
        <div className="advice-body">
          <RichContent markdown={course.professorAdviceMarkdown} />
        </div>
      </details>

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

      <section style={{ marginTop: 32 }}>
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
      </section>
    </div>
  );
}
