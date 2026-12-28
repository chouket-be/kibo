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
import { fmt, useI18n } from '../i18n';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { studyChapters } from '../utils/selfStudy';
import { checkinLessons, studyTarget } from '../utils/studyDay';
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

const PURPOSE_CLASSES: Record<StudyPurpose, string> = {
  learn: 'accent',
  practice: 'accent',
  reinforce: 'bad',
  review: 'warn',
  'oral-prep': 'accent',
  'exam-warmup': 'ok',
};

export function ScheduleView({ initialDate }: ScheduleViewProps) {
  const { t } = useI18n();
  const { termConfig, planTerm, getCourse } = useCourseCatalog();
  const purposeLabel: Record<StudyPurpose, string> = {
    learn: t.schedule.purposeLearn,
    practice: t.schedule.purposePractice,
    reinforce: t.schedule.purposeReinforce,
    review: t.schedule.purposeReview,
    'oral-prep': t.schedule.purposeOral,
    'exam-warmup': t.schedule.purposeWarmup,
  };
  const modeLabel: Record<DayMode, string> = {
    normal: t.schedule.modeNormal,
    light: t.schedule.modeLight,
    rest: t.schedule.modeRest,
  };
  const getConsequence = (score: number): { label: string; cls: string } => {
    if (score < 50) return { label: t.schedule.consReinforce, cls: 'bad' };
    if (score < 80) return { label: t.schedule.consReview, cls: 'warn' };
    return { label: t.schedule.consSolid, cls: 'ok' };
  };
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
            <h1 className="page-title">{termConfig.period.label === 'Study schedule' ? t.app.blocusSchedule : termConfig.period.label}</h1>
            <p className="page-lead">{t.schedule.emptyLead}</p>
          </div>
        </header>
        <div className="empty-state">
          {t.schedule.emptyBody}
        </div>
      </div>
    );
  }

  return (
    <div>
      <header className="schedule-header">
        <div>
          <div className="hub-date-line">
            {planTerm.personalSchedule
              ? fmt(t.schedule.personalLine, { start: planTerm.personalSchedule.dayStart, end: planTerm.personalSchedule.dayEnd, commute: planTerm.personalSchedule.commuteMin })
              : termConfig.schedulePreset === 'semester'
                ? t.schedule.semesterLine
                : termConfig.schedulePreset === 'early'
                  ? t.schedule.earlyLine
                  : t.schedule.blocusLine}{' '}
            {t.schedule.adaptsSuffix}
          </div>
          <h1 className="page-title">{termConfig.period.label === 'Study schedule' ? t.app.blocusSchedule : termConfig.period.label}</h1>
          <p className="page-lead">
            {t.schedule.lead}
            {todayStr < periodStart && ` ${fmt(t.schedule.startsOnSentence, { date: formatLongDate(periodStart, t.locale) })}`}
          </p>
        </div>

        <div className="schedule-kpis">
          <div className="kpi-cell">
            <span className="fact-label">{t.schedule.kpiDay}</span>
            <span className="kpi-val">
              {day.dayIndex + 1} / {day.totalDays}
            </span>
          </div>
          <div className="kpi-cell">
            <span className="fact-label">{t.schedule.kpiLogged}</span>
            <span className="kpi-val">{loggedDays.length}</span>
          </div>
          <div className="kpi-cell">
            <span className="fact-label">{t.schedule.kpiEnergy}</span>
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
          <span>{t.schedule.tabDaily}</span>
        </button>
        <button
          type="button"
          className={`chapter-tab btn-tab-reset ${viewTab === 'readiness' ? 'active' : ''}`}
          onClick={() => setViewTab('readiness')}
        >
          <Gauge size={15} />
          <span>{t.schedule.tabReadiness}</span>
        </button>
        <button
          type="button"
          className={`chapter-tab btn-tab-reset ${viewTab === 'trends' ? 'active' : ''}`}
          onClick={() => setViewTab('trends')}
        >
          <TrendingUp size={15} />
          <span>{t.schedule.tabTrends}</span>
          {loggedDays.length > 0 && <span className="tab-count">{loggedDays.length}</span>}
        </button>
      </div>

      {viewTab === 'daily' ? (
        <>
          {studyPlan.courses.filter((c) => c.status === 'late').map((c) => (
            <button key={c.courseId} type="button" className="late-banner" onClick={() => setViewTab('readiness')}>
              {fmt(t.schedule.lateBanner, { code: getCourse(c.courseId).code, projected: c.projected, count: c.atRisk.length })}
            </button>
          ))}

          {/* Horizontal date ribbon */}
          <div className="ribbon-wrap">
            <div className="date-ribbon" ref={ribbonRef} role="tablist" aria-label={t.schedule.blocusDaysAria}>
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
                    <span className="dp-weekday">{formatWeekdayShort(d.date, t.locale)}</span>
                    <span className="dp-day">{d.date.slice(8)}</span>
                    <span className="dp-month">{formatShortDate(d.date, t.locale).split(' ')[1]}</span>
                    <span className="dp-dots">
                      {examCourse && (
                        <span className="course-dot" style={{ background: examCourse.colorVar }} title={fmt(t.schedule.examDotTitle, { code: examCourse.code })} />
                      )}
                      {d.feedback && <span className="dp-logged-dot" title={t.schedule.feedbackDotTitle} />}
                      {d.mode !== 'normal' && !d.isExamDay && <span className="dp-mode-dot" title={fmt(t.schedule.modeDotTitle, { mode: modeLabel[d.mode] })} />}
                    </span>
                  </button>
                );
              })}
            </div>

            {todayStr >= periodStart && todayStr <= periodEnd && day.date !== todayStr && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => selectDate(todayStr)}>
                {t.common.today}
              </button>
            )}
          </div>

          {/* Day toolbar */}
          <div className="day-toolbar">
            <div>
              <h2 className="serif" style={{ margin: 0, fontSize: '1.45rem', fontWeight: 600 }}>
                {formatLongDate(day.date, t.locale)}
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
                  {t.schedule.dayPacing}
                </span>
                <div className="filter-pills" role="group" aria-label={t.schedule.dayModeAria}>
                  {(['normal', 'light', 'rest'] as DayMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`filter-pill ${day.mode === m ? 'active' : ''}`}
                      onClick={() => setDayMode(day.date, m)}
                    >
                      {modeLabel[m]}
                    </button>
                  ))}
                </div>
                {day.date === todayStr && day.mode !== 'rest' && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => replanDay(day.date)} title={t.schedule.replanTitle}>
                    <RefreshCw size={13} />
                    {t.schedule.replanToday}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Main 2-column grid: Timetable | Check-in */}
          <div className="schedule-grid">
            <div className="timetable" aria-label={t.schedule.timetableAria}>
              {day.blocks.map((block) => {
                const isNow = isBlockCurrentNow(day.date, block.start, block.end);
                const course = block.courseId ? getCourse(block.courseId) : null;
                const target = course && studyTarget(block, course);
                const blockHref = target?.href;

                const savedLessonScore =
                  block.kind === 'study' && block.courseId && block.chapterId
                    ? day.feedback?.lessons[lessonKey(block.courseId, block.chapterId)]?.score
                    : undefined;

                const pLabel = block.purpose ? purposeLabel[block.purpose] : null;
                const pCls = block.purpose ? PURPOSE_CLASSES[block.purpose] : '';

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
                          {isNow && <span className="status-tag accent">{t.schedule.now}</span>}
                          {block.done && <span className="status-tag ok">{t.schedule.done}</span>}
                          {block.missed && <span className="status-tag bad">{t.schedule.missed}</span>}
                          {block.pinned && <Lock size={12} className="muted" aria-label={t.schedule.pinnedAria} />}
                          {block.kind === 'meal' && <span className="status-tag">{t.schedule.kindMeal}</span>}
                          {block.kind === 'relax' && <span className="status-tag">{t.schedule.kindRelax}</span>}
                          {block.kind === 'class' && <span className="status-tag">{t.schedule.kindClass}</span>}
                          {block.kind === 'commute' && <span className="status-tag warn">{t.schedule.kindCommute}</span>}
                          {pLabel && block.kind === 'study' && (
                            <span className={`status-tag ${pCls}`}>{pLabel}</span>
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
                            {target?.authored ? t.schedule.openChapter : t.schedule.openCourseSyllabus}
                          </a>
                          {block.slot !== undefined && day.date <= todayStr && (
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => setSessionsDone(day.date, { [lessonKey(block.courseId!, block.chapterId!)]: !block.done })}
                            >
                              {block.done ? t.schedule.markNotDone : t.schedule.markDone}
                            </button>
                          )}
                          {block.slot !== undefined && day.date >= todayStr && !block.done && !block.missed && (
                            <button type="button" className="link-btn" aria-expanded={editing === block.id} onClick={() => setEditing(editing === block.id ? null : block.id)}>
                              {t.schedule.change}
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
                if (Object.keys(studied).length) setSessionsDone(day.date, studied);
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
  const { t } = useI18n();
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
        <span>{t.schedule.anotherChapter}</span>
        <select value={key} onChange={(e) => apply(() => onPin(day.date, block.slot!, e.target.value))}>
          {courses.filter((c) => day.date < courseExamDate[c.id]).map((c) => (
            <optgroup key={c.id} label={c.code}>
              {studyChapters(c).map((ch) => (
                <option key={ch.id} value={lessonKey(c.id, ch.id)}>
                  {String(ch.num).padStart(2, '0')}. {ch.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        <span>{t.schedule.swapWith}</span>
        <select
          value=""
          onChange={(e) => {
            const o = others[Number(e.target.value)];
            if (!o) return;
            apply(() => { onPin(day.date, block.slot!, o.k); onPin(o.d.date, o.b.slot!, key); });
          }}
        >
          <option value="" disabled>{t.schedule.chooseSession}</option>
          {others.map((o, i) => (
            <option key={o.b.id} value={i}>
              {formatWeekdayShort(o.d.date, t.locale)} {formatShortDate(o.d.date, t.locale)}, {o.b.start}: {getCourse(o.b.courseId!).code} {String(o.b.chapterNum).padStart(2, '0')}
            </option>
          ))}
        </select>
      </label>
      <div className="tb-edit-actions">
        {block.pinned ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => apply(() => onPin(day.date, block.slot!, null))}>
            {t.schedule.letPlanDecide}
          </button>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => apply(() => onPin(day.date, block.slot!, key))}>
            <Lock size={13} />
            {t.schedule.keepItHere}
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          {t.common.cancel}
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
  const { t } = useI18n();
  const getConsequence = (score: number): { label: string; cls: string } => {
    if (score < 50) return { label: t.schedule.consReinforce, cls: 'bad' };
    if (score < 80) return { label: t.schedule.consReview, cls: 'warn' };
    return { label: t.schedule.consSolid, cls: 'ok' };
  };
  const { state: { activity, chapterNotes } } = useStudyStore();
  const uniqueLessons = useMemo(
    () => checkinLessons(day, chapters, { activity, chapterNotes }),
    [day, chapters, activity, chapterNotes]
  );

  const { getCourse } = useCourseCatalog();
  const [dayFeeling, setDayFeeling] = useState<number>(day.feedback?.dayFeeling ?? 70);
  // Not moved yet: the level measured by the quizzes, flashcards and exercises
  const [scores, setScores] = useState<Record<string, number>>({});
  const measured = (key: string) => {
    const m: Mastery | undefined = chapters.find((c) => c.key === key)?.mastery;
    return m && (m.quizAnswered || m.failedExercises) ? Math.round(m.level / 5) * 5 : 60;
  };
  const scoreOf = (key: string) => scores[key] ?? day.feedback?.lessons[key]?.score;
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isStudied = (l: { key: string; done: boolean }) => toggled[l.key] ?? (l.done || !!day.feedback?.lessons[l.key]);
  const [note, setNote] = useState<string>(day.feedback?.note ?? '');
  const [justSaved, setJustSaved] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lessons: Record<string, LessonFeedback> = {};
    const studied: Record<string, boolean> = {};
    const excluded: string[] = [];
    for (const l of uniqueLessons) {
      if (l.planned && isStudied(l) !== l.done) studied[l.key] = isStudied(l);
      if (!l.planned && !isStudied(l)) excluded.push(l.key);
      const score = scoreOf(l.key);
      if (!isStudied(l) || score === undefined) continue;
      lessons[l.key] = {
        key: l.key,
        courseId: l.courseId,
        chapterId: l.chapterId,
        chapterTitle: l.title,
        score,
      };
    }
    onSave({
      date: day.date,
      dayFeeling,
      lessons,
      ...(excluded.length ? { excluded } : {}),
      note: note.trim(),
      savedAt: Date.now(),
    }, studied);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 2200);
  };

  const checkinTime = day.blocks.find((block) => block.kind === 'checkin')?.start;
  const feelingPreview =
    dayFeeling < 45
      ? t.schedule.feelingLow
      : dayFeeling < 60
        ? t.schedule.feelingMid
        : t.schedule.feelingHigh;

  if (future)
    return (
      <aside className="checkin-card">
        <div className="panel-label">{t.schedule.checkinTitle}</div>
        <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
          {t.schedule.checkinFuture}
        </p>
      </aside>
    );

  return (
    <aside className="checkin-card" aria-label={t.schedule.checkinAria}>
      <form onSubmit={handleSubmit}>
        <div className="panel-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{t.schedule.checkinTitle}{checkinTime && ` (${checkinTime})`}</span>
          {day.feedback && (
            <span className="status-tag ok">
              <Check size={11} style={{ marginRight: 3 }} />
              {t.schedule.logged}
            </span>
          )}
        </div>

        <h3 className="serif" style={{ margin: '0 0 14px', fontSize: '1.25rem' }}>
          {fmt(t.schedule.howDidDateGo, { date: formatShortDate(day.date, t.locale) })}
        </h3>

        {/* Overall feeling */}
        <div className="ci-block">
          <div className="ci-slider-head">
            <label htmlFor="ci-feeling">{t.schedule.overallFeeling}</label>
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
              [35, t.schedule.presetTough],
              [55, t.schedule.presetOkay],
              [75, t.schedule.presetGood],
              [90, t.schedule.presetGreat],
            ].map(([val, lbl]) => (
              <button
                key={String(val)}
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
              {t.schedule.whatDidYouStudy}
            </div>
            <div className="ci-lessons">
              {uniqueLessons.map((l) => {
                const course = getCourse(l.courseId);
                const score = scoreOf(l.key);
                const val = score ?? measured(l.key);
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
                            {!l.planned && ` · ${t.schedule.offPlan}`}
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
                        {studied ? t.schedule.studied : t.schedule.notStudied}
                      </button>
                    </div>
                    {studied && (<>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      aria-label={fmt(t.schedule.understandingAria, { title: l.title })}
                      aria-valuetext={score === undefined ? t.schedule.unrated : `${score}%`}
                      value={val}
                      onChange={(e) => setScores((prev) => ({ ...prev, [l.key]: Number(e.target.value) }))}
                    />
                    {score === undefined ? (
                      <div className="preset-row">
                        <span className="muted">{t.schedule.unrated}</span>
                        <button type="button" className="preset-btn" onClick={() => setScores((prev) => ({ ...prev, [l.key]: val }))}>
                          {fmt(t.schedule.confirmScore, { pct: val })}
                        </button>
                      </div>
                    ) : (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={`status-tag ${cons.cls}`} style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                        {cons.label}
                      </span>
                      <span className="muted mono" style={{ fontSize: '0.68rem' }}>
                        {val}%
                      </span>
                    </div>
                    )}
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
            {t.schedule.reflectionOptional}
          </label>
          <textarea
            id="ci-note"
            className="quiz-textarea"
            style={{ minHeight: 74, margin: 0 }}
            placeholder={t.schedule.reflectionPlaceholder}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <button type="submit" className={`btn ${justSaved ? 'btn-ok' : ''}`} style={{ width: '100%' }}>
          {justSaved ? (
            <>
              <Check size={15} />
              {t.schedule.savedUpdated}
            </>
          ) : day.feedback ? (
            t.schedule.updateCheckin
          ) : (
            t.schedule.saveCheckin
          )}
        </button>
      </form>
    </aside>
  );
}

/* ---------- Follow-Through & Trends ---------- */
function TrendsPanel({ plan }: { plan: DailySchedule[] }) {
  const { t } = useI18n();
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
              {t.schedule.trendsTitle}
            </h2>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
              {t.schedule.trendsSub}
            </p>
          </div>
          {logged.length > 0 && (
            <div style={{ display: 'flex', gap: 14, fontSize: '0.78rem', alignItems: 'center' }} className="muted">
              <span>
                <span style={{ display: 'inline-block', width: 12, height: 2, background: 'var(--accent)', verticalAlign: 'middle', marginRight: 5 }} />
                {t.schedule.trendsDayFeeling}
              </span>
              <span>
                <span style={{ display: 'inline-block', width: 12, height: 2, background: 'var(--ok)', verticalAlign: 'middle', marginRight: 5 }} />
                {t.schedule.trendsAvgLesson}
              </span>
            </div>
          )}
        </div>

        {logged.length === 0 ? (
          <div className="empty-state">
            {t.schedule.trendsEmptyPrefix} <strong>{t.schedule.trendsEmptyTab}</strong> {t.schedule.trendsEmptySuffix}
          </div>
        ) : (
          <svg viewBox={`0 0 ${chart.W} ${chart.H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={t.schedule.trendsChartAria}>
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
                  {formatShortDate(p.date, t.locale)}
                </text>
              </g>
            ))}
          </svg>
        )}
      </section>
    </div>
  );
}
