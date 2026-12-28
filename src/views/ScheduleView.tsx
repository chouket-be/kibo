import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Coffee,
  Flame,
  Gauge,
  GraduationCap,
  Lock,
  Navigation,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import { useCourseCatalog } from '../store/courseStore';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { ChapterTab, CourseId } from '../types/course';
import { DailySchedule, DayFeedback, DayMode, LessonFeedback, ScheduleBlock, StudyPurpose } from '../types/schedule';
import { Mastery } from '../utils/mastery';
import { StudyPlan } from '../utils/planner';
import { routeToHash } from '../utils/router';
import {
  buildExamDayMap,
  formatLongDate,
  formatShortDate,
  formatWeekdayShort,
  getTodayDateStr,
  isBlockCurrentNow,
  lessonKey,
} from '../utils/scheduleEngine';
import { ReadinessPanel } from './ReadinessPanel';

interface ScheduleViewProps {
  initialDate?: string;
}

const PURPOSE_LABELS: Record<StudyPurpose, { label: string; tagClass: string }> = {
  learn: { label: 'Deep study', tagClass: 'accent' },
  practice: { label: 'Practice', tagClass: 'accent' },
  reinforce: { label: 'Reinforce', tagClass: 'bad' },
  review: { label: 'Review', tagClass: 'warn' },
  'oral-prep': { label: 'Oral prep', tagClass: 'accent' },
  'exam-warmup': { label: 'Exam warm-up', tagClass: 'ok' },
};

/** The tab where the work of the session starts. */
const PURPOSE_TAB: Record<StudyPurpose, ChapterTab> = {
  learn: 'study',
  practice: 'exercises',
  reinforce: 'quiz',
  review: 'flashcards',
  'oral-prep': 'study',
  'exam-warmup': 'flashcards',
};

function getConsequence(score: number): { label: string; cls: string } {
  if (score < 50) return { label: 'Reinforce soon', cls: 'bad' };
  if (score < 80) return { label: 'Review later', cls: 'warn' };
  return { label: 'Solid', cls: 'ok' };
}

export function ScheduleView({ initialDate }: ScheduleViewProps) {
  const { termConfig, getCourse } = useCourseCatalog();
  const periodStart = termConfig.period.start;
  const periodEnd = termConfig.period.end;
  const { saveDayFeedback, setDayMode, setSessionsDone, pinSession, replanDay } = useStudyStore();
  const [viewTab, setViewTab] = useState<'daily' | 'readiness' | 'trends'>('daily');
  const [editing, setEditing] = useState<string | null>(null);
  const todayStr = getTodayDateStr();

  const studyPlan = usePlan();
  const plan = studyPlan.days;

  const defaultDate = useMemo(() => {
    if (initialDate && plan.some((d) => d.date === initialDate)) return initialDate;
    if (todayStr >= periodStart && todayStr <= periodEnd) return todayStr;
    return periodStart;
  }, [initialDate, plan, todayStr, periodStart, periodEnd]);

  const [selectedDate, setSelectedDate] = useState(defaultDate);

  useEffect(() => {
    if (initialDate && plan.some((d) => d.date === initialDate)) {
      setSelectedDate(initialDate);
    }
  }, [initialDate, plan]);

  const day = plan.find((d) => d.date === selectedDate) ?? plan[0];

  const loggedDays = useMemo(() => plan.filter((d) => !!d.feedback), [plan]);
  const avgEnergy = useMemo(() => {
    if (!loggedDays.length) return null;
    const sum = loggedDays.reduce((acc, d) => acc + (d.feedback?.dayFeeling ?? 0), 0);
    return Math.round(sum / loggedDays.length);
  }, [loggedDays]);

  const ribbonRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const activeEl = ribbonRef.current?.querySelector('.date-pill.active') as HTMLElement | null;
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [selectedDate]);

  const selectDate = (date: string) => {
    setSelectedDate(date);
    window.history.replaceState(null, '', routeToHash({ name: 'schedule', date }));
  };

  if (!day) {
    return (
      <div>
        <header className="schedule-header">
          <div>
            <h1 className="page-title">{termConfig.period.label}</h1>
            <p className="page-lead">No study days are available in the configured period.</p>
          </div>
        </header>
        <div className="empty-state">
          Check your term period start and end dates to generate a schedule.
        </div>
      </div>
    );
  }

  return (
    <div>
      <header className="schedule-header">
        <div>
          <div className="hub-date-line">
            {termConfig.personalSchedule
              ? `Personal timetable · ${termConfig.personalSchedule.dayStart} – ${termConfig.personalSchedule.dayEnd} · ${termConfig.personalSchedule.commuteMin}m commute each way`
              : termConfig.schedulePreset === 'semester'
                ? 'Evenings on weekdays · daytime on weekends'
                : termConfig.schedulePreset === 'early'
                  ? '08:00 – 19:30 · 3 meal/break pauses'
                  : '10:00 – 22:00 · 3 meal breaks · 2 relax breaks'}{' '}
            · adapts to your results
          </div>
          <h1 className="page-title">{termConfig.period.label}</h1>
          <p className="page-lead">
            The plan uses your quiz answers, flashcards, exercises and check-ins. Weak chapters come back sooner, solid ones give you time. Today’s plan stays fixed while you work.
            {todayStr < periodStart && ` It starts on ${formatLongDate(periodStart)}.`}
          </p>
        </div>

        <div className="schedule-kpis">
          <div className="kpi-cell">
            <span className="fact-label">Day</span>
            <span className="kpi-val">
              {day.dayIndex + 1} / {day.totalDays}
            </span>
          </div>
          <div className="kpi-cell">
            <span className="fact-label">Days logged</span>
            <span className="kpi-val">{loggedDays.length}</span>
          </div>
          <div className="kpi-cell">
            <span className="fact-label">Avg energy</span>
            <span className="kpi-val">{avgEnergy !== null ? `${avgEnergy}%` : '—'}</span>
          </div>
        </div>
      </header>

      <div className="chapter-tabs" style={{ marginTop: 12, marginBottom: 20 }}>
        <button
          type="button"
          className={`chapter-tab btn-tab-reset ${viewTab === 'daily' ? 'active' : ''}`}
          onClick={() => setViewTab('daily')}
        >
          <Calendar size={15} />
          <span>Daily Plan</span>
        </button>
        <button
          type="button"
          className={`chapter-tab btn-tab-reset ${viewTab === 'readiness' ? 'active' : ''}`}
          onClick={() => setViewTab('readiness')}
        >
          <Gauge size={15} />
          <span>Readiness</span>
        </button>
        <button
          type="button"
          className={`chapter-tab btn-tab-reset ${viewTab === 'trends' ? 'active' : ''}`}
          onClick={() => setViewTab('trends')}
        >
          <TrendingUp size={15} />
          <span>Trends</span>
          {loggedDays.length > 0 && <span className="tab-count">{loggedDays.length}</span>}
        </button>
      </div>

      {viewTab === 'daily' ? (
        <>
          {studyPlan.courses.filter((c) => c.status === 'late').map((c) => (
            <button key={c.courseId} type="button" className="late-banner" onClick={() => setViewTab('readiness')}>
              <strong>{getCourse(c.courseId).code} is late.</strong> {c.projected}% expected at the exam, {c.atRisk.length} chapters under 60%. See what to do.
            </button>
          ))}

          {/* Horizontal date ribbon */}
          <div className="ribbon-wrap">
            <div className="date-ribbon" ref={ribbonRef} role="tablist" aria-label="Blocus days">
              {plan.map((d) => {
                const isSelected = d.date === day.date;
                const isToday = d.date === todayStr;
                const examCourse = d.examCourseId ? getCourse(d.examCourseId) : null;
                return (
                  <button
                    key={d.date}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`date-pill ${isSelected ? 'active' : ''} ${isToday ? 'today' : ''} ${d.isExamDay ? 'exam' : ''}`}
                    onClick={() => selectDate(d.date)}
                  >
                    <span className="dp-weekday">{formatWeekdayShort(d.date)}</span>
                    <span className="dp-day">{d.date.slice(8)}</span>
                    <span className="dp-month">{formatShortDate(d.date).split(' ')[1]}</span>
                    <span className="dp-dots">
                      {examCourse && (
                        <span className="course-dot" style={{ background: examCourse.colorVar }} title={`${examCourse.code} exam`} />
                      )}
                      {d.feedback && <span className="dp-logged-dot" title="Feedback logged" />}
                      {d.mode !== 'normal' && !d.isExamDay && <span className="dp-mode-dot" title={`${d.mode} day`} />}
                    </span>
                  </button>
                );
              })}
            </div>

            {todayStr >= periodStart && todayStr <= periodEnd && day.date !== todayStr && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => selectDate(todayStr)}>
                Today
              </button>
            )}
          </div>

          {/* Day toolbar */}
          <div className="day-toolbar">
            <div>
              <h2 className="serif" style={{ margin: 0, fontSize: '1.45rem', fontWeight: 600 }}>
                {formatLongDate(day.date)}
              </h2>
              {day.adaptiveNote && (
                <div className="adaptive-banner">
                  <Sparkles size={14} style={{ flexShrink: 0 }} />
                  <span>{day.adaptiveNote}</span>
                </div>
              )}
            </div>

            {!day.isExamDay && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Day pacing:
                </span>
                <div className="filter-pills" role="group" aria-label="Day mode">
                  {(['normal', 'light', 'rest'] as DayMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`filter-pill ${day.mode === m ? 'active' : ''}`}
                      onClick={() => setDayMode(day.date, m)}
                      style={{ textTransform: 'capitalize' }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {day.date === todayStr && day.mode !== 'rest' && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => replanDay(day.date)} title="Plan the remaining sessions again with your latest results">
                    <RefreshCw size={13} />
                    Replan the rest of today
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Main 2-column grid: Timetable | Check-in */}
          <div className="schedule-grid">
            <div className="timetable" aria-label="Daily timetable">
              {day.blocks.map((block) => {
                const isNow = isBlockCurrentNow(day.date, block.start, block.end);
                const course = block.courseId ? getCourse(block.courseId) : null;
                const isAuthored =
                  course && block.chapterId ? course.chapters.some((ch) => ch.id === block.chapterId) : false;
                const blockHref =
                  course && block.chapterId
                    ? isAuthored
                      ? routeToHash({ name: 'chapter', courseId: course.id, chapterId: block.chapterId, tab: block.purpose ? PURPOSE_TAB[block.purpose] : 'study' })
                      : routeToHash({ name: 'course', courseId: course.id })
                    : course
                      ? routeToHash({ name: 'course', courseId: course.id })
                      : undefined;

                const savedLessonScore =
                  block.kind === 'study' && block.courseId && block.chapterId
                    ? day.feedback?.lessons[lessonKey(block.courseId, block.chapterId)]?.score
                    : undefined;

                const purposeInfo = block.purpose ? PURPOSE_LABELS[block.purpose] : null;

                return (
                  <article
                    key={block.id}
                    className={`tb-row tb-${block.kind} ${isNow ? 'is-now' : ''} ${block.done ? 'is-done' : ''} ${block.missed ? 'is-missed' : ''}`}
                    style={course ? ({ ['--tb-accent' as string]: course.colorVar } as React.CSSProperties) : undefined}
                  >
                    <div className="tb-time">
                      <span className="mono">{block.start}</span>
                      <span className="tb-time-end mono">{block.end}</span>
                      <span className="tb-dur mono">{block.durationMin}m</span>
                    </div>

                    <div className="tb-body">
                      <div className="tb-top">
                        <div className="tb-title-wrap">
                          {block.kind === 'meal' && <Utensils size={14} className="muted" />}
                          {block.kind === 'relax' && <Coffee size={14} className="muted" />}
                          {block.kind === 'class' && <GraduationCap size={14} className="muted" />}
                          {block.kind === 'commute' && <Navigation size={13} className="muted" />}
                          {block.kind === 'exam' && <Flame size={15} style={{ color: 'var(--tb-accent, var(--bad))' }} />}

                          {course && (
                            <span
                              className="tb-course-tag"
                              style={{ color: course.colorVar, borderColor: `color-mix(in srgb, ${course.colorVar} 35%, transparent)`, background: `color-mix(in srgb, ${course.colorVar} 10%, transparent)` }}
                            >
                              {course.code}
                              {block.chapterNum !== undefined ? ` · ${String(block.chapterNum).padStart(2, '0')}` : ''}
                            </span>
                          )}

                          {blockHref && block.kind !== 'exam' ? (
                            <a href={blockHref} className="tb-title-link">
                              {block.title}
                            </a>
                          ) : (
                            <span className="tb-title">{block.title}</span>
                          )}
                        </div>

                        <div className="tb-badges">
                          {isNow && <span className="status-tag accent">Now</span>}
                          {block.done && <span className="status-tag ok">Done</span>}
                          {block.missed && <span className="status-tag bad">Missed</span>}
                          {block.pinned && <Lock size={12} className="muted" aria-label="Fixed by you" />}
                          {block.kind === 'meal' && <span className="status-tag">Meal</span>}
                          {block.kind === 'relax' && <span className="status-tag">Relax</span>}
                          {block.kind === 'class' && <span className="status-tag">Class</span>}
                          {block.kind === 'commute' && <span className="status-tag warn">Commute</span>}
                          {purposeInfo && block.kind === 'study' && (
                            <span className={`status-tag ${purposeInfo.tagClass}`}>{purposeInfo.label}</span>
                          )}
                          {savedLessonScore !== undefined && (
                            <span className={`status-tag ${getConsequence(savedLessonScore).cls}`}>
                              {savedLessonScore}%
                            </span>
                          )}
                        </div>
                      </div>

                      {block.subtitle && <div className="tb-sub">{block.subtitle}</div>}
                      {block.adaptiveReason && (
                        <div className="tb-reason">
                          <Sparkles size={12} />
                          <span>{block.adaptiveReason}</span>
                        </div>
                      )}
                      {block.kind === 'study' && blockHref && (
                        <div className="tb-action">
                          <a href={blockHref} className="tb-open-link">
                            {isAuthored ? 'Open chapter' : 'Open course syllabus'}
                          </a>
                          {block.slot !== undefined && day.date <= todayStr && (
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => setSessionsDone(day.date, { [lessonKey(block.courseId!, block.chapterId!)]: !block.done })}
                            >
                              {block.done ? 'Mark as not done' : 'Mark as done'}
                            </button>
                          )}
                          {block.slot !== undefined && day.date >= todayStr && !block.done && !block.missed && (
                            <button type="button" className="link-btn" aria-expanded={editing === block.id} onClick={() => setEditing(editing === block.id ? null : block.id)}>
                              Change
                            </button>
                          )}
                        </div>
                      )}
                      {editing === block.id && (
                        <SessionEditor
                          block={block}
                          day={day}
                          plan={plan}
                          onPin={(date, slot, key) => pinSession(date, slot, key)}
                          onClose={() => setEditing(null)}
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* End-of-day check-in card */}
            <DayCheckinPanel
              key={day.date}
              day={day}
              future={day.date > todayStr}
              chapters={studyPlan.chapters}
              onSave={(fb, studied) => {
                setSessionsDone(day.date, studied);
                saveDayFeedback(day.date, fb);
              }}
            />
          </div>
        </>
      ) : viewTab === 'readiness' ? (
        <ReadinessPanel plan={studyPlan} />
      ) : (
        <TrendsPanel plan={plan} />
      )}
    </div>
  );
}

/* ---------- Change a session ---------- */
function SessionEditor({
  block,
  day,
  plan,
  onPin,
  onClose,
}: {
  block: ScheduleBlock;
  day: DailySchedule;
  plan: DailySchedule[];
  onPin: (date: string, slot: number, key: string | null) => void;
  onClose: () => void;
}) {
  const { courses, termConfig, getCourse } = useCourseCatalog();
  const { courseExamDate } = buildExamDayMap(courses, termConfig.period.end);
  const key = lessonKey(block.courseId!, block.chapterId!);
  // The other sessions of the next seven days that can be exchanged with this one
  const others = plan
    .filter((d) => d.dayIndex >= day.dayIndex && d.dayIndex <= day.dayIndex + 7)
    .flatMap((d) => d.blocks.filter((b) => b.slot !== undefined && !b.done && !b.missed && b.id !== block.id).map((b) => ({ d, b, k: lessonKey(b.courseId!, b.chapterId!) })))
    .filter(({ d, b, k }) => k !== key && d.date < courseExamDate[block.courseId!] && day.date < courseExamDate[b.courseId!]);
  const apply = (f: () => void) => { f(); onClose(); };

  return (
    <div className="tb-edit">
      <label>
        <span>Another chapter</span>
        <select value={key} onChange={(e) => apply(() => onPin(day.date, block.slot!, e.target.value))}>
          {courses.filter((c) => day.date < courseExamDate[c.id]).map((c) => (
            <optgroup key={c.id} label={c.code}>
              {c.chapters.map((ch) => (
                <option key={ch.id} value={lessonKey(c.id, ch.id)}>
                  {String(ch.num).padStart(2, '0')}. {ch.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        <span>Swap with</span>
        <select
          value=""
          onChange={(e) => {
            const o = others[Number(e.target.value)];
            if (!o) return;
            apply(() => { onPin(day.date, block.slot!, o.k); onPin(o.d.date, o.b.slot!, key); });
          }}
        >
          <option value="" disabled>Choose a session…</option>
          {others.map((o, i) => (
            <option key={o.b.id} value={i}>
              {formatWeekdayShort(o.d.date)} {formatShortDate(o.d.date)}, {o.b.start}: {getCourse(o.b.courseId!).code} {String(o.b.chapterNum).padStart(2, '0')}
            </option>
          ))}
        </select>
      </label>
      <div className="tb-edit-actions">
        {block.pinned ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => apply(() => onPin(day.date, block.slot!, null))}>
            Let the plan decide
          </button>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => apply(() => onPin(day.date, block.slot!, key))}>
            <Lock size={13} />
            Keep it here
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/* ---------- Check-in Panel ---------- */
function DayCheckinPanel({
  day,
  future,
  chapters,
  onSave,
}: {
  day: DailySchedule;
  future: boolean;
  chapters: StudyPlan['chapters'];
  onSave: (fb: DayFeedback, studied: Record<string, boolean>) => void;
}) {
  const uniqueLessons = useMemo(() => {
    const map = new Map<string, { key: string; courseId: CourseId; chapterId: string; chapterNum?: number; title: string; done: boolean }>();
    for (const b of day.blocks) {
      if (b.kind !== 'study' || !b.courseId || !b.chapterId) continue;
      const k = lessonKey(b.courseId, b.chapterId);
      if (!map.has(k)) {
        map.set(k, { key: k, courseId: b.courseId, chapterId: b.chapterId, chapterNum: b.chapterNum, title: b.title, done: !!b.done });
      }
    }
    return Array.from(map.values());
  }, [day.blocks]);

  const { getCourse } = useCourseCatalog();
  const [dayFeeling, setDayFeeling] = useState<number>(day.feedback?.dayFeeling ?? 70);
  // Not moved yet: the level measured by the quizzes, flashcards and exercises
  const [scores, setScores] = useState<Record<string, number>>({});
  const measured = (key: string) => {
    const m: Mastery | undefined = chapters.find((c) => c.key === key)?.mastery;
    return m && (m.quizAnswered || m.failedExercises) ? Math.round(m.level / 5) * 5 : 60;
  };
  const scoreOf = (key: string) => scores[key] ?? day.feedback?.lessons[key]?.score ?? measured(key);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isStudied = (l: { key: string; done: boolean }) => toggled[l.key] ?? (l.done || !!day.feedback?.lessons[l.key]);
  const [note, setNote] = useState<string>(day.feedback?.note ?? '');
  const [justSaved, setJustSaved] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lessons: Record<string, LessonFeedback> = {};
    const studied: Record<string, boolean> = {};
    for (const l of uniqueLessons) {
      if (isStudied(l) !== l.done) studied[l.key] = isStudied(l);
      if (!isStudied(l)) continue;
      lessons[l.key] = {
        key: l.key,
        courseId: l.courseId,
        chapterId: l.chapterId,
        chapterTitle: l.title,
        score: scoreOf(l.key),
      };
    }
    onSave({
      date: day.date,
      dayFeeling,
      lessons,
      note: note.trim(),
      savedAt: Date.now(),
    }, studied);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2200);
  };

  const feelingPreview =
    dayFeeling < 45
      ? 'Tomorrow enters recovery pacing: evening block shifts to light recall.'
      : dayFeeling < 60
        ? 'Two days under 60% in a row trigger recovery pacing.'
        : 'Standard energy — tomorrow keeps the full 5-block rhythm.';

  if (future)
    return (
      <aside className="checkin-card">
        <div className="panel-label">End-of-day check-in</div>
        <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
          This day can still change with your results. You can check in when it starts.
        </p>
      </aside>
    );

  return (
    <aside className="checkin-card" aria-label="End-of-day feedback">
      <form onSubmit={handleSubmit}>
        <div className="panel-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>End-of-day check-in (21:40)</span>
          {day.feedback && (
            <span className="status-tag ok">
              <Check size={11} style={{ marginRight: 3 }} />
              Logged
            </span>
          )}
        </div>

        <h3 className="serif" style={{ margin: '0 0 14px', fontSize: '1.25rem' }}>
          How did {formatShortDate(day.date)} go?
        </h3>

        {/* Overall feeling */}
        <div className="ci-block">
          <div className="ci-slider-head">
            <label htmlFor="ci-feeling">Overall day feeling</label>
            <span className="mono ci-score">{dayFeeling}%</span>
          </div>
          <input
            id="ci-feeling"
            type="range"
            min="0"
            max="100"
            step="5"
            value={dayFeeling}
            onChange={(e) => setDayFeeling(Number(e.target.value))}
          />
          <div className="preset-row">
            {[
              [35, 'Tough'],
              [55, 'Okay'],
              [75, 'Good'],
              [90, 'Great'],
            ].map(([val, lbl]) => (
              <button
                key={lbl}
                type="button"
                className={`preset-btn ${dayFeeling === val ? 'active' : ''}`}
                onClick={() => setDayFeeling(val as number)}
              >
                {val}% {lbl}
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: '0.78rem', margin: '8px 0 0' }}>
            {feelingPreview}
          </p>
        </div>

        {/* Per-lesson sliders */}
        {uniqueLessons.length > 0 && (
          <div className="ci-block">
            <div className="panel-label" style={{ marginBottom: 10 }}>
              What did you study?
            </div>
            <div className="ci-lessons">
              {uniqueLessons.map((l) => {
                const course = getCourse(l.courseId);
                const val = scoreOf(l.key);
                const studied = isStudied(l);
                const cons = getConsequence(val);
                return (
                  <div key={l.key} className="ci-lesson-row">
                    <div className="ci-lesson-top">
                      <span className="ci-lesson-name">
                        <span className="course-dot" style={{ background: course.colorVar }} />
                        <span>
                          <span className="mono muted" style={{ fontSize: '0.74rem', marginRight: 5 }}>
                            {course.code}
                            {l.chapterNum !== undefined ? `·${String(l.chapterNum).padStart(2, '0')}` : ''}
                          </span>
                          {l.title}
                        </span>
                      </span>
                      <button
                        type="button"
                        className={`preset-btn ci-studied ${studied ? 'active' : ''}`}
                        aria-pressed={studied}
                        onClick={() => setToggled((p) => ({ ...p, [l.key]: !studied }))}
                      >
                        {studied ? 'Studied' : 'Not studied'}
                      </button>
                    </div>
                    {studied && (<>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      aria-label={`Understanding for ${l.title}`}
                      value={val}
                      onChange={(e) => setScores((prev) => ({ ...prev, [l.key]: Number(e.target.value) }))}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={`status-tag ${cons.cls}`} style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                        {cons.label}
                      </span>
                      <span className="muted mono" style={{ fontSize: '0.68rem' }}>
                        {val}%
                      </span>
                    </div>
                    </>)}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Reflection note */}
        <div className="ci-block">
          <label htmlFor="ci-note" className="panel-label" style={{ display: 'block', marginBottom: 6 }}>
            Reflection (optional)
          </label>
          <textarea
            id="ci-note"
            className="quiz-textarea"
            style={{ minHeight: 74, margin: 0 }}
            placeholder="What clicked? What slowed you down today?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <button type="submit" className={`btn ${justSaved ? 'btn-ok' : ''}`} style={{ width: '100%' }}>
          {justSaved ? (
            <>
              <Check size={15} />
              Saved — schedule updated
            </>
          ) : day.feedback ? (
            'Update check-in'
          ) : (
            'Save check-in'
          )}
        </button>
      </form>
    </aside>
  );
}

/* ---------- Follow-Through & Trends ---------- */
function TrendsPanel({ plan }: { plan: DailySchedule[] }) {
  const logged = useMemo(() => plan.filter((d) => !!d.feedback), [plan]);

  // Build SVG dual-line chart for Day Feeling % and Avg Lesson %
  const chart = useMemo(() => {
    const W = 720;
    const H = 220;
    const padL = 42;
    const padR = 18;
    const padT = 18;
    const padB = 34;
    const pw = W - padL - padR;
    const ph = H - padT - padB;
    const n = logged.length;
    const xOf = (i: number) => (n <= 1 ? padL + pw / 2 : padL + (i / (n - 1)) * pw);
    const yOf = (v: number) => padT + ph - (v / 100) * ph;

    const points = logged.map((d, i) => {
      const fb = d.feedback!;
      const ls = Object.values(fb.lessons);
      const avgLesson = ls.length ? Math.round(ls.reduce((a, b) => a + b.score, 0) / ls.length) : null;
      return { date: d.date, feeling: fb.dayFeeling, avgLesson, x: xOf(i) };
    });

    const feelingPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${yOf(p.feeling).toFixed(1)}`).join(' ');
    const lessonPts = points.filter((p) => p.avgLesson !== null);
    const lessonPath = lessonPts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${yOf(p.avgLesson!).toFixed(1)}`)
      .join(' ');

    return { W, H, padL, padR, padT, padB, pw, ph, yOf, points, feelingPath, lessonPts, lessonPath };
  }, [logged]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Dual-line chart */}
      <section className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <h2 className="section-heading" style={{ margin: 0 }}>
              Energy &amp; Understanding Trend
            </h2>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
              Tracked from your daily 21:40 check-ins.
            </p>
          </div>
          {logged.length > 0 && (
            <div style={{ display: 'flex', gap: 14, fontSize: '0.78rem', alignItems: 'center' }} className="muted">
              <span>
                <span style={{ display: 'inline-block', width: 12, height: 2, background: 'var(--accent)', verticalAlign: 'middle', marginRight: 5 }} />
                Day feeling %
              </span>
              <span>
                <span style={{ display: 'inline-block', width: 12, height: 2, background: 'var(--ok)', verticalAlign: 'middle', marginRight: 5 }} />
                Avg lesson %
              </span>
            </div>
          )}
        </div>

        {logged.length === 0 ? (
          <div className="empty-state">
            No check-ins logged yet. Save your first end-of-day feedback in the <strong>Daily Plan</strong> tab to see your trend.
          </div>
        ) : (
          <svg viewBox={`0 0 ${chart.W} ${chart.H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Energy and lesson understanding trend">
            {[0, 25, 50, 75, 100].map((v) => (
              <g key={v}>
                <line x1={chart.padL} x2={chart.W - chart.padR} y1={chart.yOf(v)} y2={chart.yOf(v)} stroke="var(--border)" strokeDasharray={v === 0 ? undefined : '3,4'} />
                <text x={chart.padL - 8} y={chart.yOf(v) + 4} textAnchor="end" fontSize="11" fill="var(--ink-muted)" fontFamily="var(--font-mono)">
                  {v}%
                </text>
              </g>
            ))}
            {chart.points.length > 1 && (
              <>
                <path d={chart.feelingPath} fill="none" stroke="var(--accent)" strokeWidth="2.4" />
                {chart.lessonPts.length > 1 && <path d={chart.lessonPath} fill="none" stroke="var(--ok)" strokeWidth="2.2" strokeDasharray="5,3" />}
              </>
            )}
            {chart.points.map((p) => (
              <g key={p.date}>
                <circle cx={p.x} cy={chart.yOf(p.feeling)} r="4.5" fill="var(--accent)" stroke="var(--bg-surface)" strokeWidth="2" />
                {p.avgLesson !== null && (
                  <circle cx={p.x} cy={chart.yOf(p.avgLesson)} r="4" fill="var(--ok)" stroke="var(--bg-surface)" strokeWidth="2" />
                )}
                <text x={p.x} y={chart.H - 10} textAnchor="middle" fontSize="10" fill="var(--ink-muted)" fontFamily="var(--font-mono)">
                  {formatShortDate(p.date)}
                </text>
              </g>
            ))}
          </svg>
        )}
      </section>
    </div>
  );
}
