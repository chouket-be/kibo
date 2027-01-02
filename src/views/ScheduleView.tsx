import { useEffect, useMemo, useRef, useState } from 'react';
import { Chip, ChipTone, Glyph, GlyphName, PageHeader, StatusIcon, StatusName } from '../components/Tiwi';
import { useCourseCatalog } from '../store/courseStore';
import { fmt, useI18n } from '../i18n';
import { usePlan } from '../store/usePlan';
import { useStudyStore } from '../store/useStudyStore';
import { studyChapters } from '../utils/selfStudy';
import { checkinLessons, studyTarget } from '../utils/studyDay';
import { DailySchedule, DayFeedback, DayMode, LessonFeedback, ScheduleBlock, StudyPurpose } from '../types/schedule';
import { Mastery } from '../utils/mastery';
import { StudyPlan , FREE_SLOT } from '../utils/planner';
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

type Tag = { tone: ChipTone; icon: StatusName };

const PURPOSE_TAGS: Record<StudyPurpose, Tag> = {
  learn: { tone: 'muted', icon: 'todo' },
  practice: { tone: 'muted', icon: 'todo' },
  reinforce: { tone: 'err', icon: 'revisit' },
  review: { tone: 'warn', icon: 'revisit' },
  'oral-prep': { tone: 'muted', icon: 'todo' },
  'exam-warmup': { tone: 'warn', icon: 'exam' },
};

/** What a score of understanding leads to. */
const consequenceTag = (score: number): Tag =>
  score < 50 ? { tone: 'err', icon: 'error' } : score < 80 ? { tone: 'warn', icon: 'revisit' } : { tone: 'ok', icon: 'mastered' };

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
    const activeEl = ribbonRef.current?.querySelector('[aria-selected="true"]') as HTMLElement | null;
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [selectedDate]);

  // Which sides of the ribbon hide more days.
  useEffect(() => {
    const el = ribbonRef.current;
    if (!el) return;
    const mark = () => {
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      el.dataset.overflow = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
    };
    mark();
    el.addEventListener('scroll', mark, { passive: true });
    const resized = new ResizeObserver(mark);
    resized.observe(el);
    return () => {
      el.removeEventListener('scroll', mark);
      resized.disconnect();
    };
  }, [viewTab, plan.length]);

  const selectDate = (date: string) => {
    setSelectedDate(date);
    window.history.replaceState(null, '', routeToHash({ name: 'schedule', date }));
  };

  const title = termConfig.period.label === 'Study schedule' ? t.app.blocusSchedule : termConfig.period.label;

  if (!day) {
    return (
      <>
        <PageHeader title={title} lead={t.schedule.emptyLead} />
        <div className="tiwi-empty">{t.schedule.emptyBody}</div>
      </>
    );
  }

  const hours = planTerm.personalSchedule
    ? fmt(t.schedule.personalLine, { start: planTerm.personalSchedule.dayStart, end: planTerm.personalSchedule.dayEnd, commute: planTerm.personalSchedule.commuteMin })
    : termConfig.schedulePreset === 'semester'
      ? t.schedule.semesterLine
      : termConfig.schedulePreset === 'early'
        ? t.schedule.earlyLine
        : t.schedule.blocusLine;
  const tabs: ['daily' | 'readiness' | 'trends', string][] = [
    ['daily', t.schedule.tabDaily],
    ['readiness', t.schedule.tabReadiness],
    ['trends', t.schedule.tabTrends],
  ];

  const tabGlyph: Record<'daily' | 'readiness' | 'trends', GlyphName> = {
    daily: 'planning',
    readiness: 'bilan',
    trends: 'progress',
  };

  return (
    <>
      <PageHeader
        title={title}
        lead={`${hours}${todayStr < periodStart ? ` · ${fmt(t.schedule.startsOnSentence, { date: formatLongDate(periodStart, t.locale) })}` : ''}`}
        tabs={
          <div className="tiwi-tabs" role="tablist">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" role="tab" className="tiwi-tab" aria-selected={viewTab === id} onClick={() => setViewTab(id)}>
                <Glyph name={tabGlyph[id]} />
                <span>{label}</span>
                {id === 'trends' && loggedDays.length > 0 && <span className="tiwi-nav-count">{loggedDays.length}</span>}
              </button>
            ))}
          </div>
        }
      />

      <div className="kb-row kb-caption">
        <span>{t.schedule.kpiDay} <strong className="kb-num">{day.dayIndex + 1} / {day.totalDays}</strong></span>
        <span>{t.schedule.kpiLogged} <strong className="kb-num">{loggedDays.length}</strong></span>
        {avgEnergy !== null && <span>{t.schedule.kpiEnergy} <strong className="kb-num">{avgEnergy}%</strong></span>}
      </div>

      {viewTab === 'daily' ? (
        <>
          {studyPlan.courses.filter((c) => c.status === 'late').map((c) => (
            <button key={c.courseId} type="button" className="tiwi-error kb-late" onClick={() => setViewTab('readiness')}>
              <Chip tone="err" icon="error">{t.readiness.statusLate}</Chip>
              <span>{fmt(t.schedule.lateBanner, { code: getCourse(c.courseId).code, projected: c.projected, count: c.atRisk.length })}</span>
            </button>
          ))}

          {/* Horizontal date ribbon */}
          <div className="kb-row kb-ribbon-wrap">
            <div className="tiwi-ribbon kb-ribbon" ref={ribbonRef} role="tablist" aria-label={t.schedule.blocusDaysAria}>
              {plan.map((d) => {
                const examCourse = d.examCourseId ? getCourse(d.examCourseId) : null;
                return (
                  <button
                    key={d.date}
                    type="button"
                    role="tab"
                    aria-selected={d.date === day.date}
                    aria-current={d.date === todayStr ? 'date' : undefined}
                    data-exam={examCourse ? 'true' : undefined}
                    className="tiwi-day kb-day"
                    onClick={() => selectDate(d.date)}
                  >
                    <span>{formatWeekdayShort(d.date, t.locale)}</span>
                    <span className="kb-day-num kb-num">{d.date.slice(8)}</span>
                    <span>{formatShortDate(d.date, t.locale).split(' ')[1]}</span>
                    {examCourse && (
                      <span className="kb-day-mark" title={fmt(t.schedule.examDotTitle, { code: examCourse.code })}>
                        <StatusIcon name="exam" />
                        {examCourse.code}
                      </span>
                    )}
                    {d.mode !== 'normal' && !d.isExamDay && (
                      <span className="kb-day-mark" title={fmt(t.schedule.modeDotTitle, { mode: modeLabel[d.mode] })}>{modeLabel[d.mode]}</span>
                    )}
                    {d.feedback && (
                      <span className="kb-day-mark" role="img" aria-label={t.schedule.feedbackDotTitle} title={t.schedule.feedbackDotTitle}>
                        <StatusIcon name="corrected" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {todayStr >= periodStart && todayStr <= periodEnd && day.date !== todayStr && (
              <button type="button" className="tiwi-btn" onClick={() => selectDate(todayStr)}>
                {t.common.today}
              </button>
            )}
          </div>

          {/* Day toolbar */}
          <div className="kb-row kb-split">
            <h2 className="kb-heading">{formatLongDate(day.date, t.locale)}</h2>
            {!day.isExamDay && (
              <div className="kb-row">
                <span className="kb-caption">{t.schedule.dayPacing}</span>
                <div className="tiwi-keys kb-pacing" role="group" aria-label={t.schedule.dayModeAria}>
                  {(['normal', 'light', 'rest'] as DayMode[]).map((m) => (
                    <button key={m} type="button" aria-pressed={day.mode === m} onClick={() => setDayMode(day.date, m)}>
                      {modeLabel[m]}
                    </button>
                  ))}
                </div>
                {day.date === todayStr && day.mode !== 'rest' && (
                  <button type="button" className="kb-link kb-tap" onClick={() => replanDay(day.date)} title={t.schedule.replanTitle}>
                    <Glyph name="refresh" />
                    <span>{t.schedule.replanToday}</span>
                  </button>
                )}
              </div>
            )}
          </div>
          {day.adaptiveNote && <div className="tiwi-annotation">{day.adaptiveNote}</div>}
          {day.optional && (
            <div className="tiwi-annotation">
              {day.optional.subtitle} ({day.optional.start}–{day.optional.end}):{' '}
              <a href={studyTarget(day.optional, getCourse(day.optional.courseId!), day.date).href}>
                {getCourse(day.optional.courseId!).code} · {day.optional.title}
              </a>
            </div>
          )}

          {/* Main 2-column grid: Timetable | Check-in */}
          <div className="tiwi-bilan">
            <ol className="tiwi-plan-list" aria-label={t.schedule.timetableAria}>
              {day.blocks.map((block) => {
                const isNow = isBlockCurrentNow(day.date, block.start, block.end);
                const course = block.courseId ? getCourse(block.courseId) : null;
                const target = course && studyTarget(block, course, day.date);
                const blockHref = target?.href;
                const canEdit = block.kind === 'study' && !!blockHref && block.slot !== undefined
                  && day.date >= todayStr && !block.done && !block.missed;

                const savedLessonScore =
                  block.kind === 'study' && block.courseId && block.chapterId
                    ? day.feedback?.lessons[lessonKey(block.courseId, block.chapterId)]?.score
                    : undefined;

                const kindGlyph =
                  block.kind === 'meal' ? 'meal' as const
                  : block.kind === 'relax' ? 'break' as const
                  : block.kind === 'class' ? 'lecture' as const
                  : block.kind === 'commute' ? 'commute' as const
                  : null;
                const kindLabel =
                  block.kind === 'meal' ? t.schedule.kindMeal
                  : block.kind === 'relax' ? t.schedule.kindRelax
                  : block.kind === 'class' ? t.schedule.kindClass
                  : block.kind === 'commute' ? t.schedule.kindCommute
                  : null;
                const variant =
                  block.kind === 'meal' || block.kind === 'relax' ? 'tiwi-plan-break'
                  : block.kind === 'commute' ? 'tiwi-plan-commute'
                  : block.purpose === 'review' || block.purpose === 'reinforce' ? 'tiwi-plan-revoir'
                  : '';
                const slotState =
                  block.kind === 'exam' ? 'exam'
                  : block.missed ? 'missed'
                  : block.done ? 'done'
                  : isNow ? 'now'
                  : undefined;

                return (
                  <li key={block.id} className={`tiwi-plan-slot ${variant}`} data-state={slotState} data-course={block.courseId}>
                    <div className="tiwi-plan-time">
                      <div>{block.start}</div>
                      <div>{block.end}</div>
                      <div>{block.durationMin}m</div>
                    </div>

                    <div className="kb-stack kb-tight">
                      <div className="kb-row">
                        {course && (
                          <strong className="kb-row kb-tight">
                            <span className="tiwi-dot" style={{ background: course.colorVar }} />
                            {course.code}
                            {block.chapterNum !== undefined ? ` · ${String(block.chapterNum).padStart(2, '0')}` : ''}
                          </strong>
                        )}
                        {kindLabel && (
                          <span className="kb-row kb-tight">
                            {kindGlyph && <Glyph name={kindGlyph} />}
                            {kindLabel}
                          </span>
                        )}
                        {block.pinned && (
                          <span className="kb-row kb-tight">
                            <Glyph name="pin" />
                            {t.schedule.pinnedAria}
                          </span>
                        )}
                        {isNow && <Chip tone="act" icon="progress">{t.schedule.now}</Chip>}
                        {block.done && <Chip tone="ok" icon="corrected">{t.schedule.done}</Chip>}
                        {block.missed && <Chip tone="err" icon="error">{t.schedule.missed}</Chip>}
                        {block.kind === 'exam' && course && <Chip tone="warn" icon="exam">{fmt(t.schedule.examDotTitle, { code: course.code })}</Chip>}
                        {block.purpose && block.kind === 'study' && <Chip {...PURPOSE_TAGS[block.purpose]}>{purposeLabel[block.purpose]}</Chip>}
                        {savedLessonScore !== undefined && <Chip {...consequenceTag(savedLessonScore)}>{savedLessonScore}%</Chip>}
                      </div>

                      {blockHref && block.kind !== 'exam' ? (
                        <a href={blockHref} className="kb-slot-title">{block.title}</a>
                      ) : (
                        <span className="kb-slot-title">{block.title}</span>
                      )}
                      {block.subtitle && <span className="kb-caption">{block.subtitle}</span>}
                      {block.adaptiveReason && <span className="kb-caption">{block.adaptiveReason}</span>}
                      {block.kind === 'study' && blockHref && (
                        <div className="kb-row">
                          <a href={blockHref} className="kb-link kb-tap">
                            {target?.work ? t.work.startSession : target?.authored ? t.schedule.openChapter : t.schedule.openCourseSyllabus}
                          </a>
                          {target?.work && (
                            <a href={target.chapterHref} className="kb-link kb-tap">{t.schedule.openChapter}</a>
                          )}
                          {block.slot !== undefined && day.date <= todayStr && (
                            <button
                              type="button"
                              className="kb-link kb-tap"
                              onClick={() => setSessionsDone(day.date, { [lessonKey(block.courseId!, block.chapterId!)]: !block.done })}
                            >
                              {block.done ? t.schedule.markNotDone : t.schedule.markDone}
                            </button>
                          )}
                          {canEdit && (
                            <button type="button" className="kb-link kb-tap" onClick={() => pinSession(day, block.slot!, FREE_SLOT)}>
                              <Glyph name="delete" />
                              <span>{t.common.remove}</span>
                            </button>
                          )}
                          {canEdit && (
                            <button type="button" className="kb-link kb-tap" aria-expanded={editing === block.id} onClick={() => setEditing(editing === block.id ? null : block.id)}>
                              {t.schedule.change}
                            </button>
                          )}
                        </div>
                      )}
                      {canEdit && editing === block.id && (
                        <SessionEditor
                          key={`${block.id}:${block.start}:${block.courseId}:${block.chapterId}`}
                          block={block}
                          day={day}
                          plan={plan}
                          onPin={pinSession}
                          onClose={() => setEditing(null)}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
            {day.freed?.map((free) => (
              <div key={free.slot}>
                <button type="button" className="tiwi-btn" onClick={() => pinSession(day, free.slot, null)}>
                  <Glyph name="refresh" />
                  <span>{fmt(t.schedule.restore, { start: free.start, end: free.end })}</span>
                </button>
              </div>
            ))}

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
    </>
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
  onPin: (day: DailySchedule, slot: number, key: string | null) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { courses, termConfig, getCourse } = useCourseCatalog();
  const { courseExamDate } = buildExamDayMap(courses, termConfig.period.end);
  const key = lessonKey(block.courseId!, block.chapterId!);
  const [draft, setDraft] = useState<{ kind: 'chapter' | 'swap'; value: string } | null>(null);
  const chapterGroups = courses
    .filter((c) => day.date < courseExamDate[c.id])
    .map((course) => ({ course, chapters: studyChapters(course) }));
  // The other sessions of the next seven days that can be exchanged with this one
  const others = plan
    .filter((d) => d.dayIndex >= day.dayIndex && d.dayIndex <= day.dayIndex + 7)
    .flatMap((d) => d.blocks.filter((b) => b.slot !== undefined && !b.done && !b.missed && b.id !== block.id).map((b) => {
      const k = lessonKey(b.courseId!, b.chapterId!);
      return { d, b, k, value: `${b.id}:${b.start}:${k}` };
    }))
    .filter(({ d, b, k }) => k !== key && d.date < courseExamDate[block.courseId!] && day.date < courseExamDate[b.courseId!]);
  const chapter = draft?.kind === 'chapter' ? draft.value : null;
  const replacement = chapter && chapterGroups.some(({ course, chapters }) =>
    chapters.some((ch) => lessonKey(course.id, ch.id) === chapter)
  ) ? chapter : null;
  const swap = draft?.kind === 'swap' ? others.find((o) => o.value === draft.value) : undefined;
  if (draft && !replacement && !swap) setDraft(null);

  const apply = (f: () => void) => { f(); onClose(); };

  return (
    <div className="tiwi-plan-edit">
      <label className="tiwi-field">
        <span className="tiwi-label">{t.schedule.anotherChapter}</span>
        <select
          className="tiwi-input"
          value={replacement ?? key}
          onChange={(e) => setDraft(e.target.value === key ? null : { kind: 'chapter', value: e.target.value })}
        >
          {chapterGroups.map(({ course, chapters }) => (
            <optgroup key={course.id} label={course.code}>
              {chapters.map((ch) => (
                <option key={ch.id} value={lessonKey(course.id, ch.id)}>
                  {String(ch.num).padStart(2, '0')}. {ch.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="tiwi-field">
        <span className="tiwi-label">{t.schedule.swapWith}</span>
        <select
          className="tiwi-input"
          value={swap?.value ?? ''}
          onChange={(e) => setDraft(e.target.value ? { kind: 'swap', value: e.target.value } : null)}
        >
          <option value="">{t.schedule.chooseSession}</option>
          {others.map((o) => (
            <option key={o.value} value={o.value}>
              {/* The chapter first: a phone cuts the end of the line */}
              {getCourse(o.b.courseId!).code} {String(o.b.chapterNum).padStart(2, '0')} · {formatWeekdayShort(o.d.date, t.locale)} {formatShortDate(o.d.date, t.locale)}, {o.b.start}
            </option>
          ))}
        </select>
      </label>
      <div className="kb-row">
        {replacement || swap ? (
          <button type="button" className="tiwi-btn tiwi-btn-primary" onClick={() => apply(() => {
            if (swap) {
              onPin(day, block.slot!, swap.k);
              onPin(swap.d, swap.b.slot!, key);
            } else if (replacement) {
              onPin(day, block.slot!, replacement);
            }
          })}>
            {t.common.save}
          </button>
        ) : block.pinned ? (
          <button type="button" className="tiwi-btn" onClick={() => apply(() => onPin(day, block.slot!, null))}>
            {t.schedule.letPlanDecide}
          </button>
        ) : (
          <button type="button" className="tiwi-btn" onClick={() => apply(() => onPin(day, block.slot!, key))}>
            <Glyph name="pin" />
            <span>{t.schedule.keepItHere}</span>
          </button>
        )}
        <button type="button" className="tiwi-btn tiwi-btn-quiet" onClick={onClose}>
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
  const consequenceLabel = (score: number) =>
    score < 50 ? t.schedule.consReinforce : score < 80 ? t.schedule.consReview : t.schedule.consSolid;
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
      <aside className="tiwi-tomorrow">
        <h3 className="kb-heading">{t.schedule.checkinTitle}</h3>
        <p className="kb-caption kb-flat">{t.schedule.checkinFuture}</p>
      </aside>
    );

  return (
    <aside className="tiwi-tomorrow" aria-label={t.schedule.checkinAria}>
      <form className="kb-stack" onSubmit={handleSubmit}>
        <div className="kb-row kb-split kb-caption">
          <strong>{t.schedule.checkinTitle}{checkinTime && ` (${checkinTime})`}</strong>
          {day.feedback && <Chip tone="ok" icon="corrected">{t.schedule.logged}</Chip>}
        </div>

        <h3 className="kb-heading">
          {fmt(t.schedule.howDidDateGo, { date: formatShortDate(day.date, t.locale) })}
        </h3>

        {/* Overall feeling */}
        <div className="sim-control">
          <label htmlFor="ci-feeling">
            <span>{t.schedule.overallFeeling}</span>
            <output>{dayFeeling}%</output>
          </label>
          <input
            id="ci-feeling"
            type="range"
            min="0"
            max="100"
            step="5"
            value={dayFeeling}
            onChange={(e) => setDayFeeling(Number(e.target.value))}
          />
          <div className="tiwi-keys kb-two-lines" data-lines="2">
            {[
              [35, t.schedule.presetTough],
              [55, t.schedule.presetOkay],
              [75, t.schedule.presetGood],
              [90, t.schedule.presetGreat],
            ].map(([val, lbl]) => (
              <button key={String(val)} type="button" aria-pressed={dayFeeling === val} onClick={() => setDayFeeling(val as number)}>
                <span>{lbl}</span>
                <span className="kb-num">{val}%</span>
              </button>
            ))}
          </div>
          <p className="kb-caption kb-flat">{feelingPreview}</p>
        </div>

        {/* Per-lesson sliders */}
        {uniqueLessons.length > 0 && (
          <div className="kb-stack">
            <strong className="kb-caption">{t.schedule.whatDidYouStudy}</strong>
            {uniqueLessons.map((l) => {
              const course = getCourse(l.courseId);
              const score = scoreOf(l.key);
              const val = score ?? measured(l.key);
              const studied = isStudied(l);
              return (
                <div key={l.key} className="sim-control kb-lesson">
                  <span className="kb-caption">
                    <span className="tiwi-dot kb-inline-dot" style={{ background: course.colorVar }} />
                    {course.code}
                    {l.chapterNum !== undefined ? `·${String(l.chapterNum).padStart(2, '0')}` : ''}
                    {!l.planned && ` · ${t.schedule.offPlan}`}
                  </span>
                  <span>{l.title}</span>
                  <button
                    type="button"
                    className="tiwi-btn kb-start"
                    aria-pressed={studied}
                    onClick={() => setToggled((p) => ({ ...p, [l.key]: !studied }))}
                  >
                    <StatusIcon name={studied ? 'corrected' : 'todo'} />
                    {studied ? t.schedule.studied : t.schedule.notStudied}
                  </button>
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
                    <div className="kb-row">
                      <span className="kb-caption">{t.schedule.unrated}</span>
                      <button type="button" className="kb-link kb-tap" onClick={() => setScores((prev) => ({ ...prev, [l.key]: val }))}>
                        {fmt(t.schedule.confirmScore, { pct: val })}
                      </button>
                    </div>
                  ) : (
                    <div className="kb-row kb-split">
                      <Chip {...consequenceTag(val)}>{consequenceLabel(val)}</Chip>
                      <span className="kb-caption kb-num">{val}%</span>
                    </div>
                  )}
                  </>)}
                </div>
              );
            })}
          </div>
        )}

        {/* Reflection note */}
        <div className="tiwi-field">
          <label className="tiwi-label" htmlFor="ci-note">{t.schedule.reflectionOptional}</label>
          <textarea
            id="ci-note"
            className="tiwi-input kb-textarea"
            placeholder={t.schedule.reflectionPlaceholder}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <button type="submit" className="tiwi-btn tiwi-btn-primary">
          {justSaved ? (
            <>
              <StatusIcon name="corrected" />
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
    <section className="tiwi-card">
      <div className="kb-stack kb-tight">
        <h2 className="kb-heading">{t.schedule.trendsTitle}</h2>
        <p className="kb-caption kb-flat">{t.schedule.trendsSub}</p>
      </div>
      {logged.length > 0 && (
        <ul className="sim-legend">
          <li><span className="sim-legend-swatch" />{t.schedule.trendsDayFeeling}</li>
          <li><span className="sim-legend-swatch" data-series="2" />{t.schedule.trendsAvgLesson}</li>
        </ul>
      )}

        {logged.length === 0 ? (
          <div className="tiwi-empty">
            {t.schedule.trendsEmptyPrefix} <strong>{t.schedule.trendsEmptyTab}</strong> {t.schedule.trendsEmptySuffix}
          </div>
        ) : (
          <div className="sim-scroll">
          <svg className="sim-svg sim-svg-wide" viewBox={`0 0 ${chart.W} ${chart.H}`} role="img" aria-label={t.schedule.trendsChartAria}>
            {[0, 25, 50, 75, 100].map((v) => (
              <g key={v}>
                <line x1={chart.padL} x2={chart.W - chart.padR} y1={chart.yOf(v)} y2={chart.yOf(v)} stroke="var(--cq-hair)" strokeDasharray={v === 0 ? undefined : '3,4'} />
                <text x={chart.padL - 8} y={chart.yOf(v) + 4} textAnchor="end" fontSize="11" fill="var(--cq-muted)" fontFamily="var(--cq-font-mono)">
                  {v}%
                </text>
              </g>
            ))}
            {chart.points.length > 1 && (
              <>
                <path d={chart.feelingPath} fill="none" stroke="var(--cq-chart-1)" strokeWidth="2.4" />
                {chart.lessonPts.length > 1 && <path d={chart.lessonPath} fill="none" stroke="var(--cq-chart-2)" strokeWidth="2.2" strokeDasharray="5,3" />}
              </>
            )}
            {chart.points.map((p) => (
              <g key={p.date}>
                <circle cx={p.x} cy={chart.yOf(p.feeling)} r="4.5" fill="var(--cq-chart-1)" stroke="var(--cq-surface)" strokeWidth="2" />
                {p.avgLesson !== null && (
                  <circle cx={p.x} cy={chart.yOf(p.avgLesson)} r="4" fill="var(--cq-chart-2)" stroke="var(--cq-surface)" strokeWidth="2" />
                )}
                <text x={p.x} y={chart.H - 10} textAnchor="middle" fontSize="10" fill="var(--cq-muted)" fontFamily="var(--cq-font-mono)">
                  {formatShortDate(p.date, t.locale)}
                </text>
              </g>
            ))}
          </svg>
          </div>
        )}
    </section>
  );
}
