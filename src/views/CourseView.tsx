import { BookOpen, ChevronDown, Download, FileText, Layers, ScrollText } from 'lucide-react';
import { RichContent } from '../components/RichContent';
import { courseProfSims, LABS } from '../data/labs';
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
  const { state, getCourseStats, getChapterStats } = useStudyStore();
  const stats = getCourseStats(course);

  const num = (id: string) => course.chapters.find((c) => c.id === id)?.num ?? 0;
  const tools = [
    ...SIMULATORS.filter((s) => s.courseId === course.id).map((s) => {
      const ch = s.chapters?.[0] ?? course.chapters.find((c) => c.simulatorIds?.includes(s.id))?.id ?? course.chapters[0]?.id;
      return { key: s.id, title: s.title, note: s.description, kind: 'Simulator', ch, tab: 'sims' as const };
    }),
    ...Object.entries(courseProfSims(course.id)).flatMap(([ch, list]) =>
      list.map(([id, title]) => ({ key: `${ch}-${id}`, title, note: `External simulator for ${course.code}`, kind: 'Professor', ch, tab: 'sims' as const }))
    ),
    ...LABS.filter((l) => l.courseId === course.id).map((l) => ({ key: l.id, title: l.title, note: l.goal, kind: 'Notebook', ch: l.chapterId, tab: 'labs' as const })),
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
            {formatCountdown(course.exam.dateIso)}
          </span>
        </div>

        <h1 className="page-title">{course.title}</h1>

        <div className="course-facts">
          <div>
            <div className="fact-label">Exam date</div>
            <div className="fact-value">{course.exam.dateLabel}</div>
          </div>
          <div>
            <div className="fact-label">Slot &amp; room</div>
            <div className="fact-value">
              {course.exam.timeLabel} · {course.exam.room}
            </div>
          </div>
          <div>
            <div className="fact-label">Format &amp; conditions</div>
            <div className="fact-value">
              {course.exam.format} ({course.exam.durationLabel}) · {course.exam.conditions}
            </div>
          </div>
          <div>
            <div className="fact-label">Weighting</div>
            <div className="fact-value">{course.exam.weightSummary}</div>
          </div>
        </div>

        {/* Segmented readiness bar */}
        <div style={{ marginTop: 14 }}>
          <div className="course-metric-line" style={{ marginBottom: 6 }}>
            <span>
              Syllabus coverage: <strong>{stats.authoredCount}</strong> of {stats.plannedCount} chapters authored
            </span>
            <span className="mono">
              {stats.pct}% mastery on authored chapters · {stats.cardsDue} cards due
            </span>
          </div>
          <div className="segmented-bar" aria-label="Chapter mastery segments">
            {course.plannedChapters.map((pc) => {
              const ch = course.chapters.find((c) => c.id === pc.id);
              const chPct = ch ? getChapterStats(ch).pct : 0;
              return (
                <span
                  key={pc.id}
                  title={`${String(pc.num).padStart(2, '0')}. ${pc.title}${ch ? ` (${chPct}%)` : ' (queued)'}`}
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
            Mock exam
          </a>
          <a
            href={routeToHash({ name: 'course-flashcards', courseId: course.id })}
            className="btn btn-secondary"
          >
            <Layers size={15} />
            Course flashcards ({stats.cardsTotal})
          </a>
          <a
            href={routeToHash({ name: 'course-glossary', courseId: course.id })}
            className="btn btn-secondary"
          >
            <BookOpen size={15} />
            Course glossary
          </a>
          {course.formulaSheetMarkdown && (
            <button type="button" className="btn btn-secondary" onClick={onOpenFormula}>
              <ScrollText size={15} />
              Formula sheet (F)
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadSynthesisPack(course, state)}
            title="Download one single Markdown file with your progress, mistakes, notes, and course digest for your AI"
          >
            <Download size={15} />
            AI Synthesis Pack (.md)
          </button>
        </div>
      </header>

      <details className="advice-disclosure" open>
        <summary>
          <span>Professor’s exam guidance &amp; logistics</span>
          <ChevronDown size={16} className="muted" />
        </summary>
        <div className="advice-body">
          <RichContent markdown={course.professorAdviceMarkdown} />
        </div>
      </details>

      <section>
        <h2 className="section-heading">Syllabus</h2>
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
                    {st.sectionsTotal} sec · {st.quizTotal} q · {st.exercisesTotal} ex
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
                  <span className="status-tag">Queued</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section style={{ marginTop: 32 }}>
        <h2 className="section-heading">Simulators and labs</h2>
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
