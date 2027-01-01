import { COURSES } from '../data';
import { BusyEvent, PersonalScheduleConfig, SchedulePreset, TERM_CONFIG } from '../term.config';
import { CourseId, CourseMeta } from '../types/course';
import { DayMode, ScheduleBlock } from '../types/schedule';
import { known } from './examTime';

export const BLOCUS_START = TERM_CONFIG.period.start;
export const BLOCUS_END = TERM_CONFIG.period.end;

export interface ExamDayConfig {
  courseId: CourseId;
  courseCode: string;
  isOral: boolean;
  timeStart: string;
  timeEnd: string;
  room: string;
  format: string;
}

function parseClockToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatMinToClock(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/** The times written for an exam, or null when none can be read. */
export function readExamTimes(course: CourseMeta): { timeStart: string; timeEnd: string } | null {
  const slot = course.exam.examDay;
  if (slot) {
    return /\d{1,2}:\d{2}/.test(slot.timeEnd) ? { timeStart: slot.timeStart, timeEnd: slot.timeEnd } : null;
  }
  const matches = course.exam.timeLabel.match(/\b(\d{1,2}:\d{2})\b/g);
  if (matches && matches.length >= 2) {
    return { timeStart: matches[0].padStart(5, '0'), timeEnd: matches[1].padStart(5, '0') };
  }
  if (matches && matches.length === 1) {
    const start = matches[0].padStart(5, '0');
    const startMin = parseClockToMin(start);
    const durMin = course.exam.format === 'Oral' ? 20 : 120;
    return { timeStart: start, timeEnd: formatMinToClock(startMin + durMin) };
  }
  return null;
}

function parseExamTimes(course: CourseMeta): { timeStart: string; timeEnd: string } {
  // The planner keeps an explicit slot as written, and needs one even when nothing is written.
  return course.exam.examDay ?? readExamTimes(course) ?? { timeStart: '09:00', timeEnd: '12:00' };
}

export function isTbaExamDate(dateIso: string | undefined): boolean {
  if (!dateIso) return true;
  const trimmed = dateIso.trim();
  return !trimmed || trimmed.toUpperCase() === 'TBA' || !/^\d{4}-\d{2}-\d{2}/.test(trimmed);
}

const EXAM_TEXT = {
  en: { Written: 'Written', Oral: 'Oral', noTime: 'time to confirm' },
  fr: { Written: 'Écrit', Oral: 'Oral', noTime: 'heure à confirmer' },
} as const;

export function buildExamDayMap(
  courses: CourseMeta[],
  fallbackEndDate = TERM_CONFIG.period.end,
  lang: ScheduleLang = 'en'
): {
  examDates: Record<string, ExamDayConfig[]>;
  courseExamDate: Record<CourseId, string>;
} {
  const examDates: Record<string, ExamDayConfig[]> = {};
  const courseExamDate: Record<CourseId, string> = {};

  for (const course of courses) {
    if (isTbaExamDate(course.exam.dateIso)) {
      courseExamDate[course.id] = fallbackEndDate;
      continue;
    }
    const dateKey = course.exam.dateIso.slice(0, 10);
    const { timeStart, timeEnd } = parseExamTimes(course);
    const format =
      course.exam.examDay?.formatSummary ??
      [
        `${EXAM_TEXT[lang][course.exam.format]}${known(course.exam.durationLabel) && ` (${course.exam.durationLabel})`}`,
        known(course.exam.conditions),
        !course.exam.examDay && !/\d{1,2}:\d{2}/.test(course.exam.timeLabel) ? EXAM_TEXT[lang].noTime : '',
      ].filter(Boolean).join(' · ');

    courseExamDate[course.id] = dateKey;
    const cfg: ExamDayConfig = {
      courseId: course.id,
      courseCode: course.code,
      isOral: course.exam.format === 'Oral',
      timeStart,
      timeEnd,
      room: course.exam.room,
      format,
    };
    if (!examDates[dateKey]) examDates[dateKey] = [];
    examDates[dateKey].push(cfg);
  }

  for (const list of Object.values(examDates)) {
    list.sort((a, b) => a.timeStart.localeCompare(b.timeStart));
  }

  return { examDates, courseExamDate };
}

const DERIVED_EXAMS = buildExamDayMap(COURSES);

export const EXAM_DATES: Record<string, ExamDayConfig[]> = DERIVED_EXAMS.examDates;
export const COURSE_EXAM_DATE: Record<CourseId, string> = DERIVED_EXAMS.courseExamDate;

export interface StudySlotTemplate {
  start: string;
  end: string;
  durationMin: number;
  label: string;
  isEvening?: boolean;
}

export function lessonKey(courseId: CourseId, chapterId: string): string {
  return `${courseId}:${chapterId}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayDateStr(now = new Date()): string {
  return toDateStr(now);
}

export function formatShortDate(dateStr: string, locale = 'en-GB'): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(parseDateStr(dateStr));
}

export function formatWeekdayShort(dateStr: string, locale = 'en-GB'): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(parseDateStr(dateStr));
}

export function formatLongDate(dateStr: string, locale = 'en-GB'): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parseDateStr(dateStr));
}

export function enumerateDates(startStr: string, endStr: string): string[] {
  const out: string[] = [];
  const cur = parseDateStr(startStr);
  const end = parseDateStr(endStr);
  while (cur.getTime() <= end.getTime()) {
    out.push(toDateStr(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

function isWeekendDate(dateStr: string): boolean {
  const day = parseDateStr(dateStr).getDay();
  return day === 0 || day === 6;
}

/** ISO weekday: 1 = Monday .. 7 = Sunday. */
export function getIsoWeekday(dateStr: string): number {
  const day = parseDateStr(dateStr).getDay();
  return day === 0 ? 7 : day;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export type ScheduleLang = 'en' | 'fr';

const SE_TEXT = {
  en: {
    homeSub: 'Online / at home',
    otherSub: 'Fixed commitment',
    onCampus: 'On campus',
    commuteTo: (site: string) => `Commute to ${site}`,
    commuteToExam: 'Travel to the exam',
    travelBuf: (m: number) => `${m}m travel buffer`,
    transferTitle: (a: string, b: string) => `Transfer: ${a} → ${b}`,
    transferSub: (m: number) => `${m}m inter-campus transfer`,
    commuteHome: (site: string) => `Commute home from ${site}`,
    protectedBreak: 'Protected break',
    eveningRecall: 'Evening recall',
    focusedStudy: 'Focused study',
    checkinTitle: 'End-of-day check-in',
    checkinSub: 'Rate day feeling & lessons studied',
    restEvening: 'Rest evening',
    restEveningSub: 'No studying scheduled tonight',
    optionalCheckin: 'Optional check-in',
    optionalCheckinSub: 'Log how rested you feel',
    lunchBreak: 'Lunch break',
    lunchDeskSub: 'Step away from your desk',
    afternoonRecharge: 'Afternoon recharge',
    rechargeSub: 'Walk, stretch, or coffee',
    weekendCheckin: 'Weekend check-in',
    weekendCheckinSub: 'Rate your week & lessons',
    dinnerBreak: 'Dinner break',
    dinnerQuickSub: 'Quick break away from screens',
    eveningCheckin: 'Evening check-in',
    eveningCheckinSub: 'Rate your session',
    breakfast: 'Breakfast',
    slowMorningSub: 'Slow morning — no studying today',
    freeRest: 'Free rest & recovery',
    freeRestSub: 'Recharge offline',
    fullMealSub: 'Full meal away from desk',
    afternoonOff: 'Afternoon off',
    afternoonOffSub: 'Rest, sport, or time with friends',
    afternoonOffBlocusSub: 'Rest, sport, or time with friends & family',
    breakfastPlan: 'Breakfast & plan review',
    earlyStartSub: 'Early bird start',
    morningRecharge: 'Morning recharge',
    stretchWalkSub: 'Stretch or short walk',
    afternoonReset: 'Afternoon reset',
    clearHeadSub: 'Clear your head',
    snackDinner: 'Snack / early dinner break',
    unplugBriefSub: 'Unplug briefly',
    dinnerUnwindSub: 'Unwind',
    lightPacingSub: 'Light day pacing',
    stepAwayScreensSub: 'Step away from screens',
    eveningFree: 'Evening free time',
    lightRestDinnerSub: 'Light day — rest before dinner',
    properBreakSub: 'Proper break',
    setIntentionsSub: 'Set intentions for the day',
    fullMealYourDeskSub: 'Full meal away from your desk',
    screenFreeSub: 'Short walk or screen-free reset',
    preEveningReset: 'Pre-evening reset',
    hydrateSub: 'Stretch, hydrate, clear your head',
    unplugCompleteSub: 'Unplug completely',
    rateDaySub: 'Rate your day & lessons',
    oralExamTitle: (code: string) => `${code} Oral Exam`,
    examTitle: (code: string) => `${code} Exam`,
    resetBetweenExams: 'Reset between exams',
    nextExamSub: (code: string, room: string) => known(room) ? `Next: ${code} in ${room}` : `Next: ${code}`,
    postExamDecomp: 'Post-exam decompression & check-in',
    examsCompletedSub: (n: number) => `${n} exams completed today`,
    postExamBreakfast: 'Post-exam breakfast',
    takeBreathSub: (code: string) => `Take a breath after ${code}`,
    recoveryRest: 'Recovery & rest',
    closeNotesSub: 'Close your notes and recharge',
    wellEarnedSub: 'Well earned',
    freeAfternoon: 'Free afternoon',
    enjoyBreakSub: 'Enjoy the break',
    dinner: 'Dinner',
    noTimersSub: 'No timers tonight',
    endWrapUp: 'End-of-day wrap-up',
    quickReflectSub: 'Record a quick reflection if you want',
    calmStartSub: 'Calm start — check exam essentials',
    lightFinalRecallSub: 'Light final recall & key formulas (no new heavy theory)',
    eatWellSub: (room: string) => `Eat well before heading to ${room}`,
    quickOutlineSub: 'Quick mental outline & review',
    transitReset: 'Transit & calm reset',
    headToSub: (room: string) => `Head to ${room}`,
    arriveEarlySub: 'Arrive early, stay relaxed',
    postExamShort: 'Post-exam decompression',
    breatheDoneSub: (code: string) => `Breathe — ${code} done`,
    celebrateSub: (code: string) => `Celebrate finishing ${code}`,
    decompressCheckin: 'Decompress & quick check-in',
    logExamFeltSub: 'Log how the exam day felt',
  },
  fr: {
    homeSub: 'En ligne / à domicile',
    otherSub: 'Engagement fixe',
    onCampus: 'Sur le campus',
    commuteTo: (site: string) => `Trajet vers ${site}`,
    commuteToExam: 'Trajet vers l’examen',
    travelBuf: (m: number) => `${m}\u00a0min de trajet`,
    transferTitle: (a: string, b: string) => `Transfert\u00a0: ${a} → ${b}`,
    transferSub: (m: number) => `${m}\u00a0min de transfert inter-campus`,
    commuteHome: (site: string) => `Retour depuis ${site}`,
    protectedBreak: 'Pause protégée',
    eveningRecall: 'Rappel du soir',
    focusedStudy: 'Étude concentrée',
    checkinTitle: 'Bilan de fin de journée',
    checkinSub: 'Note ton ressenti et les leçons étudiées',
    restEvening: 'Soirée de repos',
    restEveningSub: 'Aucune étude prévue ce soir',
    optionalCheckin: 'Bilan facultatif',
    optionalCheckinSub: 'Note ton niveau de repos',
    lunchBreak: 'Pause déjeuner',
    lunchDeskSub: 'Quitte ton bureau',
    afternoonRecharge: 'Pause après-midi',
    rechargeSub: 'Marche, étirements ou café',
    weekendCheckin: 'Bilan du week-end',
    weekendCheckinSub: 'Évalue ta semaine et tes leçons',
    dinnerBreak: 'Pause dîner',
    dinnerQuickSub: 'Courte pause loin des écrans',
    eveningCheckin: 'Bilan du soir',
    eveningCheckinSub: 'Évalue ta session',
    breakfast: 'Petit-déjeuner',
    slowMorningSub: 'Matinée tranquille — pas d’étude aujourd’hui',
    freeRest: 'Repos et récupération',
    freeRestSub: 'Recharge tes batteries hors ligne',
    fullMealSub: 'Vrai repas loin du bureau',
    afternoonOff: 'Après-midi libre',
    afternoonOffSub: 'Repos, sport ou proches',
    afternoonOffBlocusSub: 'Repos, sport ou temps avec tes proches',
    breakfastPlan: 'Petit-déjeuner et revue du plan',
    earlyStartSub: 'Démarrage matinal',
    morningRecharge: 'Pause matinale',
    stretchWalkSub: 'Étirements ou courte marche',
    afternoonReset: 'Pause après-midi',
    clearHeadSub: 'Aère-toi l’esprit',
    snackDinner: 'Collation / dîner tôt',
    unplugBriefSub: 'Déconnecte brièvement',
    dinnerUnwindSub: 'Détends-toi',
    lightPacingSub: 'Rythme de journée léger',
    stepAwayScreensSub: 'Éloigne-toi des écrans',
    eveningFree: 'Soirée libre',
    lightRestDinnerSub: 'Journée légère — repos avant le dîner',
    properBreakSub: 'Vraie pause',
    setIntentionsSub: 'Fixe tes objectifs de la journée',
    fullMealYourDeskSub: 'Vrai repas loin de ton bureau',
    screenFreeSub: 'Courte marche ou pause sans écran',
    preEveningReset: 'Pause fin de journée',
    hydrateSub: 'Étirements, eau, esprit clair',
    unplugCompleteSub: 'Déconnecte complètement',
    rateDaySub: 'Note ta journée et tes leçons',
    oralExamTitle: (code: string) => `Examen oral ${code}`,
    examTitle: (code: string) => `Examen ${code}`,
    resetBetweenExams: 'Pause entre deux examens',
    nextExamSub: (code: string, room: string) => known(room) ? `Suivant\u00a0: ${code} (${room})` : `Suivant\u00a0: ${code}`,
    postExamDecomp: 'Décompression et bilan post-examen',
    examsCompletedSub: (n: number) => `${n} examens passés aujourd’hui`,
    postExamBreakfast: 'Petit-déjeuner post-examen',
    takeBreathSub: (code: string) => `Souffle un coup après ${code}`,
    recoveryRest: 'Récupération et repos',
    closeNotesSub: 'Ferme tes notes et recharge tes batteries',
    wellEarnedSub: 'Bien mérité',
    freeAfternoon: 'Après-midi libre',
    enjoyBreakSub: 'Profite de la pause',
    dinner: 'Dîner',
    noTimersSub: 'Sans chrono ce soir',
    endWrapUp: 'Clôture de journée',
    quickReflectSub: 'Ajoute une courte note si tu veux',
    calmStartSub: 'Démarrage calme — vérifie tes affaires d’examen',
    lightFinalRecallSub: 'Rappel final léger et formules clés (rien de nouveau)',
    eatWellSub: (room: string) => `Mange bien avant de partir vers ${room}`,
    quickOutlineSub: 'Plan mental rapide et révision',
    transitReset: 'Trajet et retour au calme',
    headToSub: (room: string) => `Direction ${room}`,
    arriveEarlySub: 'Arrive tôt, reste au calme',
    postExamShort: 'Décompression post-examen',
    breatheDoneSub: (code: string) => `Respire — ${code} est passé`,
    celebrateSub: (code: string) => `Fête la fin de ${code}`,
    decompressCheckin: 'Décompression et bilan rapide',
    logExamFeltSub: 'Note comment la journée d’examen s’est passée',
  },
} as const;

interface MinuteWindow {
  startMin: number;
  endMin: number;
}

function freeWindowsWithin(
  startMin: number,
  endMin: number,
  occupied: MinuteWindow[],
  padding = 0
): MinuteWindow[] {
  const windows: MinuteWindow[] = [];
  let cursor = startMin;
  for (const block of occupied) {
    const start = block.startMin - padding;
    const end = block.endMin + padding;
    if (end <= cursor || start >= endMin) continue;
    if (start > cursor) windows.push({ startMin: cursor, endMin: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < endMin) windows.push({ startMin: cursor, endMin });
  return windows;
}

/** The campus of an exam is not known: keep the longest trip free. */
const longestCommute = (ps: PersonalScheduleConfig) =>
  Math.round(Math.max(0, ...[ps.commuteMin, ...Object.values(ps.commuteByCampus ?? {})].filter(Number.isFinite)));

/**
 * Computes study slots and fixed blocks (classes, clustered campus commutes, non-overlapping meals)
 * for a single date from a student's `PersonalScheduleConfig`.
 */
export function computePersonalDay(
  date: string,
  mode: DayMode,
  ps: PersonalScheduleConfig,
  lang: ScheduleLang = 'en',
  exams?: ScheduleBlock[]
): { slots: StudySlotTemplate[]; fixedBlocks: ScheduleBlock[] } {
  const tx = SE_TEXT[lang];
  const isoDay = getIsoWeekday(date);
  const matching: BusyEvent[] = ps.busyEvents
    .filter((ev) => (typeof ev.day === 'number' ? ev.day === isoDay : ev.day === date))
    .slice()
    .sort((a, b) => parseClockToMin(a.start) - parseClockToMin(b.start));

  let fixed: (MinuteWindow & { block: ScheduleBlock })[] = [];

  matching.forEach((ev, idx) => {
    const startMin = parseClockToMin(ev.start);
    const endMin = parseClockToMin(ev.end);
    if (endMin <= startMin) return;
    const site = (ev.campus?.trim() || 'Campus');
    fixed.push({
      startMin,
      endMin,
      block: {
        id: `${date}-cls-${idx}`,
        start: ev.start,
        end: ev.end,
        durationMin: endMin - startMin,
        kind: 'class',
        title: ev.title,
        subtitle: ev.location === 'home' ? tx.homeSub : ev.location === 'other' ? tx.otherSub : ev.campus?.trim() ? site : tx.onCampus,
      },
    });
  });

  // Case-insensitive lookup helpers for per-campus commute and symmetric inter-campus transfer times.
  const normalizeCampus = (name: string) => name.trim().toLowerCase();
  const commuteFor = (campus: string): number => {
    const norm = normalizeCampus(campus);
    if (ps.commuteByCampus) {
      for (const [k, v] of Object.entries(ps.commuteByCampus)) {
        if (normalizeCampus(k) === norm && Number.isFinite(v) && v >= 0) return Math.round(v);
      }
    }
    return Math.max(0, Math.round(ps.commuteMin || 0));
  };
  const transferBetween = (fromCampus: string, toCampus: string): number => {
    const a = normalizeCampus(fromCampus);
    const b = normalizeCampus(toCampus);
    if (ps.campusTransfers) {
      for (const [k, v] of Object.entries(ps.campusTransfers)) {
        const parts = k.split('->').map(normalizeCampus);
        if (parts.length === 2 && ((parts[0] === a && parts[1] === b) || (parts[0] === b && parts[1] === a))) {
          if (Number.isFinite(v) && v >= 0) return Math.round(v);
        }
      }
    }
    return Math.max(commuteFor(fromCampus), commuteFor(toCampus));
  };

  // Multi-campus journey tracking:
  // - Home -> Campus: emit outbound commute using campus-specific duration.
  // - Campus A -> Campus A (even across a 4h gap!): ZERO commute — student stays on campus.
  // - Campus A -> Campus B: emit one direct inter-campus transfer.
  // - Campus -> Home (explicit home event or end of day): emit return commute.
  let currentCampus: string | null = null;
  let lastCampusEndMin = 0;
  let commuteIdx = 0;

  for (const ev of matching) {
    const startMin = parseClockToMin(ev.start);
    const endMin = parseClockToMin(ev.end);
    if (endMin <= startMin) continue;
    const locKind = ev.location ?? 'campus';

    if (locKind === 'campus') {
      const site = ev.campus?.trim() || 'Campus';
      if (currentCampus === null) {
        const dur = commuteFor(site);
        if (dur > 0) {
          const goStart = Math.max(0, startMin - dur);
          if (startMin > goStart) {
            fixed.push({
              startMin: goStart,
              endMin: startMin,
              block: {
                id: `${date}-cmt-${commuteIdx++}`,
                start: formatMinToClock(goStart),
                end: formatMinToClock(startMin),
                durationMin: startMin - goStart,
                kind: 'commute',
                title: tx.commuteTo(site),
                subtitle: tx.travelBuf(dur),
              },
            });
          }
        }
      } else if (normalizeCampus(currentCampus) !== normalizeCampus(site)) {
        const dur = transferBetween(currentCampus, site);
        if (dur > 0) {
          const tStart = Math.max(lastCampusEndMin, startMin - dur);
          if (startMin > tStart) {
            fixed.push({
              startMin: tStart,
              endMin: startMin,
              block: {
                id: `${date}-cmt-${commuteIdx++}`,
                start: formatMinToClock(tStart),
                end: formatMinToClock(startMin),
                durationMin: startMin - tStart,
                kind: 'commute',
                title: tx.transferTitle(currentCampus, site),
                subtitle: tx.transferSub(startMin - tStart),
              },
            });
          }
        }
      }
      currentCampus = site;
      lastCampusEndMin = Math.max(lastCampusEndMin, endMin);
    } else if (locKind === 'home' && currentCampus !== null) {
      const dur = commuteFor(currentCampus);
      if (dur > 0 && lastCampusEndMin < startMin) {
        const backEnd = Math.min(startMin, lastCampusEndMin + dur);
        if (backEnd > lastCampusEndMin) {
          fixed.push({
            startMin: lastCampusEndMin,
            endMin: backEnd,
            block: {
              id: `${date}-cmt-${commuteIdx++}`,
              start: formatMinToClock(lastCampusEndMin),
              end: formatMinToClock(backEnd),
              durationMin: backEnd - lastCampusEndMin,
              kind: 'commute',
              title: tx.commuteHome(currentCampus),
              subtitle: tx.travelBuf(backEnd - lastCampusEndMin),
            },
          });
        }
      }
      currentCampus = null;
    }
  }

  if (currentCampus !== null) {
    const dur = commuteFor(currentCampus);
    if (dur > 0) {
      const backEnd = Math.min(23 * 60 + 59, lastCampusEndMin + dur);
      if (backEnd > lastCampusEndMin) {
        fixed.push({
          startMin: lastCampusEndMin,
          endMin: backEnd,
          block: {
            id: `${date}-cmt-${commuteIdx++}`,
            start: formatMinToClock(lastCampusEndMin),
            end: formatMinToClock(backEnd),
            durationMin: backEnd - lastCampusEndMin,
            kind: 'commute',
            title: tx.commuteHome(currentCampus),
            subtitle: tx.travelBuf(backEnd - lastCampusEndMin),
          },
        });
      }
    }
  }

  let examTrip: typeof fixed | undefined;
  if (exams) {
    const commitments = fixed.filter(({ block }) => block.kind === 'class');
    for (const block of exams) {
      commitments.push({ block, startMin: parseClockToMin(block.start), endMin: parseClockToMin(block.end) });
    }
    commitments.sort((a, b) => a.startMin - b.startMin);

    const firstExam = Math.min(...exams.map((e) => parseClockToMin(e.start)));
    const trip = longestCommute(ps);
    if (trip > 0) {
      examTrip = [];
      for (const window of freeWindowsWithin(Math.max(0, firstExam - trip), firstExam, commitments)) {
        const durationMin = window.endMin - window.startMin;
        examTrip.push({
          ...window,
          block: {
            id: `${date}-cmt-exam-${window.startMin}`,
            start: formatMinToClock(window.startMin),
            end: formatMinToClock(window.endMin),
            durationMin,
            kind: 'commute',
            title: tx.commuteToExam,
            subtitle: tx.travelBuf(durationMin),
          },
        });
      }
      commitments.push(...examTrip);
      commitments.sort((a, b) => a.startMin - b.startMin);
    }

    // Keep commitments in place; show only the parts of generated travel not already occupied.
    const travel: typeof fixed = [];
    let lastTravelEnd = 0;
    for (const { block, startMin, endMin } of fixed.sort((a, b) => a.startMin - b.startMin)) {
      if (block.kind !== 'commute') continue;
      const windows = freeWindowsWithin(Math.max(startMin, lastTravelEnd), endMin, commitments);
      lastTravelEnd = Math.max(lastTravelEnd, endMin);
      windows.forEach((window, i) => travel.push({
        ...window,
        block: window.startMin === startMin && window.endMin === endMin ? block : {
          ...block,
          id: i === 0 ? block.id : `${block.id}-${i}`,
          start: formatMinToClock(window.startMin),
          end: formatMinToClock(window.endMin),
          durationMin: window.endMin - window.startMin,
        },
      }));
    }
    fixed = [...commitments, ...travel];
  }

  // Add protected meal windows only if they don't overlap a fixed block.
  const displaced: { idx: number; title: string; startMin: number; durationMin: number; before: number }[] = [];
  const addMeal = (idx: number, title: string, startMin: number, endMin: number) =>
    fixed.push({
      startMin,
      endMin,
      block: {
        id: `${date}-meal-${idx}`,
        start: formatMinToClock(startMin),
        end: formatMinToClock(endMin),
        durationMin: endMin - startMin,
        kind: 'meal',
        title,
        subtitle: tx.protectedBreak,
      },
    });
  (ps.meals ?? []).forEach((meal, idx) => {
    const startMin = parseClockToMin(meal.start);
    const endMin = parseClockToMin(meal.end);
    if (endMin <= startMin) return;
    const hitsMeal = (w: MinuteWindow) => overlaps(startMin, endMin, w.startMin, w.endMin);
    const move = examTrip?.some(hitsMeal);
    if (fixed.some((f) => hitsMeal(f) && !(move && (f.block.kind === 'exam' || examTrip?.includes(f))))) return;
    if (move && examTrip) displaced.push({ idx, title: meal.title, startMin, durationMin: endMin - startMin, before: examTrip[0].startMin });
    else addMeal(idx, meal.title, startMin, endMin);
  });

  fixed.sort((a, b) => a.startMin - b.startMin);

  // Once the other meals are placed: the latest free time before the trip, dropped if none is long enough.
  for (const meal of displaced) {
    // Keep a displaced meal within two hours of its usual time.
    const from = Math.max(parseClockToMin(ps.dayStart), meal.startMin - 120);
    const room = freeWindowsWithin(from, meal.before, fixed)
      .filter((w) => w.endMin - w.startMin >= meal.durationMin)
      .pop();
    if (!room) continue;
    addMeal(meal.idx, meal.title, room.endMin - meal.durationMin, room.endMin);
    fixed.sort((a, b) => a.startMin - b.startMin);
  }

  if (mode === 'rest') {
    return { slots: [], fixedBlocks: fixed.map((f) => f.block) };
  }

  const winStart = parseClockToMin(ps.dayStart);
  const dayEnd = parseClockToMin(ps.dayEnd);
  const blockMin = Math.max(30, ps.blockMin ?? 90);
  const breakMin = Math.max(0, ps.breakMin ?? 15);
  const transitionMin = Math.max(0, Math.min(30, ps.transitionMin ?? 10));
  // Only with the new answers: a shorter minimum would move the sessions of an existing plan.
  const minSlotMin = ps.bestMoment ? Math.min(45, blockMin) : 45;
  // Without a daily cap the whole day is used: the best moment has nothing to choose.
  const best = ps.maxDailyStudyMin ? ps.bestMoment : undefined;

  // Warmups use only the free time before the first exam.
  const winEnd = exams?.length ? Math.min(dayEnd, parseClockToMin(exams[0].start) - transitionMin) : dayEnd;
  const freeWindows = freeWindowsWithin(winStart, winEnd, fixed, transitionMin);

  // With a daily cap, a session starts with the best moment instead of running across its start.
  const bestStart = best ? { morning: 0, afternoon: 12 * 60, evening: 18 * 60 }[best] : 0;
  const windows = freeWindows.flatMap((w) =>
    w.startMin < bestStart && w.endMin - bestStart >= minSlotMin
      ? [{ startMin: w.startMin, endMin: bestStart }, { startMin: bestStart, endMin: w.endMin }]
      : [w]
  );

  const allSlots: StudySlotTemplate[] = [];
  for (const win of windows) {
    let cur = win.startMin;
    while (win.endMin - cur >= minSlotMin) {
      const rem = win.endMin - cur;
      const dur = rem <= blockMin + breakMin + 20 ? Math.min(rem, blockMin + 15) : blockMin;
      const end = cur + dur;
      allSlots.push({
        start: formatMinToClock(cur),
        end: formatMinToClock(end),
        durationMin: dur,
        label: cur >= 19 * 60 + 30 ? tx.eveningRecall : tx.focusedStudy,
        // Evening slots only get light recall: not for a student who works best then.
        ...(cur >= 19 * 60 + 30 && ps.bestMoment !== 'evening' ? { isEvening: true } : {}),
      });
      cur = end + breakMin;
    }
  }

  const maxNormal = ps.maxDailyStudyMin && ps.maxDailyStudyMin > 0 ? ps.maxDailyStudyMin : Infinity;
  const budget =
    mode === 'light'
      ? Math.min(maxNormal, Math.max(60, Math.round(Math.min(maxNormal, allSlots.reduce((a, s) => a + s.durationMin, 0)) * 0.6)))
      : maxNormal;
  const slots: StudySlotTemplate[] = [];
  let used = 0;
  const isBest = (slot: StudySlotTemplate) =>
    (slot.start < '12:00' ? 'morning' : slot.start < '18:00' ? 'afternoon' : 'evening') === best;
  const ordered = best ? [...allSlots.filter(isBest), ...allSlots.filter((s) => !isBest(s))] : allSlots;
  for (const slot of ordered) {
    if (slots.length > 0 && used + slot.durationMin > budget) {
      const left = Math.floor(budget - used);
      if (best && left >= minSlotMin) {
        slots.push({ ...slot, end: formatMinToClock(parseClockToMin(slot.start) + left), durationMin: left });
      }
      break;
    }
    if (slots.length === 0 && slot.durationMin > budget && budget >= 30) {
      const startMin = parseClockToMin(slot.start);
      const trimmedDur = Math.floor(budget);
      slots.push({
        ...slot,
        end: formatMinToClock(startMin + trimmedDur),
        durationMin: trimmedDur,
      });
      used += trimmedDur;
      break;
    }
    slots.push(slot);
    used += slot.durationMin;
  }

  // Pins and day plans refer to a position in the day.
  slots.sort((a, b) => a.start.localeCompare(b.start));
  return { slots, fixedBlocks: fixed.map((f) => f.block) };
}

export function assemblePersonalBlocks(
  date: string,
  fixedBlocks: ScheduleBlock[],
  studyBlocks: (ScheduleBlock | undefined)[],
  dayEnd: string,
  lang: ScheduleLang = 'en'
): ScheduleBlock[] {
  const tx = SE_TEXT[lang];
  const merged: ScheduleBlock[] = [...fixedBlocks];
  for (const block of studyBlocks) if (block) merged.push(block);
  const checkinStart = merged.reduce(
    (latest, block) => Math.max(latest, parseClockToMin(block.end)),
    Math.max(0, parseClockToMin(dayEnd) - 15),
  );
  if (checkinStart < 23 * 60 + 59) {
    const checkinEnd = Math.min(23 * 60 + 59, checkinStart + 15);
    merged.push({
      id: `${date}-ci`,
      start: formatMinToClock(checkinStart),
      end: formatMinToClock(checkinEnd),
      durationMin: checkinEnd - checkinStart,
      kind: 'checkin',
      title: tx.checkinTitle,
      subtitle: tx.checkinSub,
    });
  }
  return merged.sort((a, b) => parseClockToMin(a.start) - parseClockToMin(b.start));
}

export const NORMAL_STUDY_SLOTS: StudySlotTemplate[] = [
  { start: '10:30', end: '12:30', durationMin: 120, label: 'Peak focus' },
  { start: '13:30', end: '15:15', durationMin: 105, label: 'Deep work' },
  { start: '15:45', end: '17:30', durationMin: 105, label: 'Practice & exercises' },
  { start: '18:00', end: '19:15', durationMin: 75, label: 'Consolidation' },
  { start: '20:15', end: '21:40', durationMin: 85, label: 'Evening recall', isEvening: true },
];

export const LIGHT_STUDY_SLOTS: StudySlotTemplate[] = [
  { start: '10:30', end: '12:30', durationMin: 120, label: 'Morning focus' },
  { start: '13:30', end: '15:15', durationMin: 105, label: 'Afternoon session' },
  { start: '15:45', end: '17:15', durationMin: 90, label: 'Light consolidation' },
];

const EARLY_NORMAL_SLOTS: StudySlotTemplate[] = [
  { start: '08:30', end: '10:30', durationMin: 120, label: 'Peak focus' },
  { start: '11:00', end: '12:45', durationMin: 105, label: 'Deep work' },
  { start: '13:45', end: '15:30', durationMin: 105, label: 'Practice & exercises' },
  { start: '16:00', end: '17:15', durationMin: 75, label: 'Consolidation' },
  { start: '17:45', end: '19:10', durationMin: 85, label: 'Evening recall', isEvening: true },
];

const EARLY_LIGHT_SLOTS: StudySlotTemplate[] = [
  { start: '08:30', end: '10:30', durationMin: 120, label: 'Morning focus' },
  { start: '11:00', end: '12:45', durationMin: 105, label: 'Midday session' },
  { start: '13:45', end: '15:15', durationMin: 90, label: 'Light consolidation' },
];

const SEMESTER_WEEKDAY_SLOTS: StudySlotTemplate[] = [
  { start: '18:00', end: '19:30', durationMin: 90, label: 'Evening study' },
  { start: '20:00', end: '21:15', durationMin: 75, label: 'Evening recall', isEvening: true },
];

const SEMESTER_WEEKDAY_LIGHT_SLOTS: StudySlotTemplate[] = [
  { start: '18:30', end: '20:00', durationMin: 90, label: 'Light evening review', isEvening: true },
];

const SEMESTER_WEEKEND_SLOTS: StudySlotTemplate[] = [
  { start: '10:00', end: '12:00', durationMin: 120, label: 'Morning focus' },
  { start: '13:30', end: '15:15', durationMin: 105, label: 'Afternoon session' },
  { start: '15:45', end: '17:15', durationMin: 90, label: 'Consolidation' },
];

const SEMESTER_WEEKEND_LIGHT_SLOTS: StudySlotTemplate[] = [
  { start: '10:00', end: '12:00', durationMin: 120, label: 'Morning focus' },
  { start: '13:30', end: '15:00', durationMin: 90, label: 'Light afternoon review' },
];

export function getStudySlotsForDate(
  date: string,
  mode: DayMode,
  preset: SchedulePreset = TERM_CONFIG.schedulePreset ?? 'blocus'
): StudySlotTemplate[] {
  if (mode === 'rest') return [];
  if (preset === 'early') return mode === 'light' ? EARLY_LIGHT_SLOTS : EARLY_NORMAL_SLOTS;
  if (preset === 'semester') {
    if (isWeekendDate(date)) return mode === 'light' ? SEMESTER_WEEKEND_LIGHT_SLOTS : SEMESTER_WEEKEND_SLOTS;
    return mode === 'light' ? SEMESTER_WEEKDAY_LIGHT_SLOTS : SEMESTER_WEEKDAY_SLOTS;
  }
  return mode === 'light' ? LIGHT_STUDY_SLOTS : NORMAL_STUDY_SLOTS;
}

export function makeFixedBlocks(
  date: string,
  mode: DayMode,
  studyBlocks: (ScheduleBlock | undefined)[],
  preset: SchedulePreset = TERM_CONFIG.schedulePreset ?? 'blocus',
  lang: ScheduleLang = 'en'
): ScheduleBlock[] {
  const tx = SE_TEXT[lang];
  if (preset === 'semester') {
    if (mode === 'rest') {
      return [
        { id: `${date}-r1`, start: '18:00', end: '21:15', durationMin: 195, kind: 'relax', title: tx.restEvening, subtitle: tx.restEveningSub },
        { id: `${date}-ci`, start: '21:15', end: '21:30', durationMin: 15, kind: 'checkin', title: tx.optionalCheckin, subtitle: tx.optionalCheckinSub },
      ];
    }
    if (isWeekendDate(date)) {
      const blocks: (ScheduleBlock | undefined)[] = [
        studyBlocks[0],
        { id: `${date}-m1`, start: '12:00', end: '13:30', durationMin: 90, kind: 'meal', title: tx.lunchBreak, subtitle: tx.lunchDeskSub },
        studyBlocks[1],
        mode === 'normal' ? { id: `${date}-r1`, start: '15:15', end: '15:45', durationMin: 30, kind: 'relax', title: tx.afternoonRecharge, subtitle: tx.rechargeSub } : undefined,
        mode === 'normal' ? studyBlocks[2] : undefined,
        { id: `${date}-ci`, start: mode === 'normal' ? '17:15' : '15:00', end: mode === 'normal' ? '17:35' : '15:20', durationMin: 20, kind: 'checkin', title: tx.weekendCheckin, subtitle: tx.weekendCheckinSub },
      ];
      return blocks.filter((b): b is ScheduleBlock => !!b);
    }
    const blocks: (ScheduleBlock | undefined)[] = [
      studyBlocks[0],
      mode === 'normal' ? { id: `${date}-m1`, start: '19:30', end: '20:00', durationMin: 30, kind: 'meal', title: tx.dinnerBreak, subtitle: tx.dinnerQuickSub } : undefined,
      mode === 'normal' ? studyBlocks[1] : undefined,
      { id: `${date}-ci`, start: mode === 'normal' ? '21:15' : '20:00', end: mode === 'normal' ? '21:30' : '20:15', durationMin: 15, kind: 'checkin', title: tx.eveningCheckin, subtitle: tx.eveningCheckinSub },
    ];
    return blocks.filter((b): b is ScheduleBlock => !!b);
  }

  if (preset === 'early') {
    if (mode === 'rest') {
      return [
        { id: `${date}-m1`, start: '08:00', end: '08:30', durationMin: 30, kind: 'meal', title: tx.breakfast, subtitle: tx.slowMorningSub },
        { id: `${date}-r1`, start: '08:30', end: '12:45', durationMin: 255, kind: 'relax', title: tx.freeRest, subtitle: tx.freeRestSub },
        { id: `${date}-m2`, start: '12:45', end: '13:45', durationMin: 60, kind: 'meal', title: tx.lunchBreak, subtitle: tx.fullMealSub },
        { id: `${date}-r2`, start: '13:45', end: '19:10', durationMin: 325, kind: 'relax', title: tx.afternoonOff, subtitle: tx.afternoonOffSub },
        { id: `${date}-ci`, start: '19:10', end: '19:30', durationMin: 20, kind: 'checkin', title: tx.optionalCheckin, subtitle: tx.optionalCheckinSub },
      ];
    }
    const blocks: (ScheduleBlock | undefined)[] = [
      { id: `${date}-m1`, start: '08:00', end: '08:30', durationMin: 30, kind: 'meal', title: tx.breakfastPlan, subtitle: tx.earlyStartSub },
      studyBlocks[0],
      { id: `${date}-r1`, start: '10:30', end: '11:00', durationMin: 30, kind: 'relax', title: tx.morningRecharge, subtitle: tx.stretchWalkSub },
      studyBlocks[1],
      { id: `${date}-m2`, start: '12:45', end: '13:45', durationMin: 60, kind: 'meal', title: tx.lunchBreak, subtitle: tx.fullMealSub },
      studyBlocks[2],
      mode === 'normal' ? { id: `${date}-r2`, start: '15:30', end: '16:00', durationMin: 30, kind: 'relax', title: tx.afternoonReset, subtitle: tx.clearHeadSub } : undefined,
      mode === 'normal' ? studyBlocks[3] : undefined,
      mode === 'normal' ? { id: `${date}-m3`, start: '17:15', end: '17:45', durationMin: 30, kind: 'meal', title: tx.snackDinner, subtitle: tx.unplugBriefSub } : undefined,
      mode === 'normal' ? studyBlocks[4] : undefined,
      { id: `${date}-ci`, start: '19:10', end: '19:30', durationMin: 20, kind: 'checkin', title: tx.checkinTitle, subtitle: tx.checkinSub },
    ];
    return blocks.filter((b): b is ScheduleBlock => !!b);
  }

  // Default 'blocus' preset (10:00–22:00)
  if (mode === 'rest') {
    return [
      { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: tx.breakfast, subtitle: tx.slowMorningSub },
      { id: `${date}-r1`, start: '10:30', end: '12:30', durationMin: 120, kind: 'relax', title: tx.freeRest, subtitle: tx.freeRestSub },
      { id: `${date}-m2`, start: '12:30', end: '13:30', durationMin: 60, kind: 'meal', title: tx.lunchBreak, subtitle: tx.fullMealSub },
      { id: `${date}-r2`, start: '13:30', end: '19:15', durationMin: 345, kind: 'relax', title: tx.afternoonOff, subtitle: tx.afternoonOffBlocusSub },
      { id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: tx.dinnerBreak, subtitle: tx.dinnerUnwindSub },
      { id: `${date}-ci`, start: '21:40', end: '22:00', durationMin: 20, kind: 'checkin', title: tx.optionalCheckin, subtitle: tx.optionalCheckinSub },
    ];
  }

  if (mode === 'light') {
    const blocks: (ScheduleBlock | undefined)[] = [
      { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: tx.breakfastPlan, subtitle: tx.lightPacingSub },
      studyBlocks[0],
      { id: `${date}-m2`, start: '12:30', end: '13:30', durationMin: 60, kind: 'meal', title: tx.lunchBreak, subtitle: tx.stepAwayScreensSub },
      studyBlocks[1],
      { id: `${date}-r1`, start: '15:15', end: '15:45', durationMin: 30, kind: 'relax', title: tx.afternoonRecharge, subtitle: tx.rechargeSub },
      studyBlocks[2],
      { id: `${date}-r2`, start: '17:15', end: '19:15', durationMin: 120, kind: 'relax', title: tx.eveningFree, subtitle: tx.lightRestDinnerSub },
      { id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: tx.dinnerBreak, subtitle: tx.properBreakSub },
      { id: `${date}-ci`, start: '21:40', end: '22:00', durationMin: 20, kind: 'checkin', title: tx.checkinTitle, subtitle: tx.rateDaySub },
    ];
    return blocks.filter((b): b is ScheduleBlock => !!b);
  }

  // Normal 10:00–22:00 day: 3 meal breaks + 2 relax breaks + 5 study blocks + check-in
  const blocks: (ScheduleBlock | undefined)[] = [
    { id: `${date}-m1`, start: '10:00', end: '10:30', durationMin: 30, kind: 'meal', title: tx.breakfastPlan, subtitle: tx.setIntentionsSub },
    studyBlocks[0],
    { id: `${date}-m2`, start: '12:30', end: '13:30', durationMin: 60, kind: 'meal', title: tx.lunchBreak, subtitle: tx.fullMealYourDeskSub },
    studyBlocks[1],
    { id: `${date}-r1`, start: '15:15', end: '15:45', durationMin: 30, kind: 'relax', title: tx.afternoonRecharge, subtitle: tx.screenFreeSub },
    studyBlocks[2],
    { id: `${date}-r2`, start: '17:30', end: '18:00', durationMin: 30, kind: 'relax', title: tx.preEveningReset, subtitle: tx.hydrateSub },
    studyBlocks[3],
    { id: `${date}-m3`, start: '19:15', end: '20:15', durationMin: 60, kind: 'meal', title: tx.dinnerBreak, subtitle: tx.unplugCompleteSub },
    studyBlocks[4],
    { id: `${date}-ci`, start: '21:40', end: '22:00', durationMin: 20, kind: 'checkin', title: tx.checkinTitle, subtitle: tx.checkinSub },
  ];
  return blocks.filter((b): b is ScheduleBlock => !!b);
}

/** Half an hour after the day's exam: once home, two hours of recovery, clear of meals and classes. */
export function recoverySlot(blocks: ScheduleBlock[], personal?: PersonalScheduleConfig): { start: string; end: string } | undefined {
  const examEnd = Math.max(...blocks.filter((b) => b.kind === 'exam').map((b) => parseClockToMin(b.end)));
  const from = examEnd + (personal ? longestCommute(personal) : 0) + 120;
  const occupied = blocks
    .filter((b) => b.kind === 'class' || b.kind === 'commute' || b.kind === 'meal')
    .map((b) => ({ startMin: parseClockToMin(b.start), endMin: parseClockToMin(b.end) }))
    .sort((a, b) => a.startMin - b.startMin);
  const until = personal ? parseClockToMin(personal.dayEnd) : 21 * 60;
  const free = freeWindowsWithin(from, until, occupied, 10).find((w) => w.endMin - w.startMin >= 30);
  return free && { start: formatMinToClock(free.startMin), end: formatMinToClock(free.startMin + 30) };
}

export function buildExamDayBlocks(
  date: string,
  examsInput: ExamDayConfig | ExamDayConfig[],
  warmUp: Pick<ScheduleBlock, 'chapterId' | 'chapterNum' | 'title'>[],
  lang: ScheduleLang = 'en',
  personal?: PersonalScheduleConfig
): ScheduleBlock[] {
  const tx = SE_TEXT[lang];
  const exams = (Array.isArray(examsInput) ? examsInput : [examsInput]).slice().sort((a, b) => a.timeStart.localeCompare(b.timeStart));
  const examBlocks: ScheduleBlock[] = exams.map((cfg, idx) => {
    const startMin = parseClockToMin(cfg.timeStart);
    const endMin = parseClockToMin(cfg.timeEnd);
    return {
      id: `${date}-ex-${idx}`,
      start: cfg.timeStart,
      end: cfg.timeEnd,
      durationMin: Math.max(15, endMin - startMin),
      kind: 'exam',
      courseId: cfg.courseId,
      title: cfg.isOral ? tx.oralExamTitle(cfg.courseCode) : tx.examTitle(cfg.courseCode),
      subtitle: [cfg.format, known(cfg.room)].filter(Boolean).join(' · '),
    };
  });

  if (personal) {
    const examStart = parseClockToMin(exams[0].timeStart);
    const warmupCount = exams.length > 1 || examStart < 12 * 60 || personal.restWeekdays?.includes(getIsoWeekday(date))
      ? 0
      : Math.min(warmUp.length, examStart >= 15 * 60 + 30 ? 2 : 1);
    const { slots, fixedBlocks } = computePersonalDay(date, warmupCount ? 'normal' : 'rest', personal, lang, examBlocks);
    const studyBlocks = slots.slice(0, warmupCount).map(({ start, end, durationMin }, i): ScheduleBlock => ({
      id: `${date}-wu${i + 1}`,
      start,
      end,
      durationMin,
      kind: 'study',
      courseId: exams[0].courseId,
      ...warmUp[i],
      subtitle: i === 0 ? tx.lightFinalRecallSub : tx.quickOutlineSub,
      purpose: 'exam-warmup',
    }));
    return assemblePersonalBlocks(date, fixedBlocks, studyBlocks, personal.dayEnd, lang);
  }

  // Multiple exams on the same day: keep timeline crisp with all exam blocks + breaks between them
  if (exams.length > 1) {
    const blocks: ScheduleBlock[] = [];
    for (let i = 0; i < examBlocks.length; i++) {
      blocks.push(examBlocks[i]);
      const curEnd = parseClockToMin(exams[i].timeEnd);
      const next = exams[i + 1];
      if (next) {
        const nextStart = parseClockToMin(next.timeStart);
        if (nextStart > curEnd) {
          blocks.push({
            id: `${date}-gap-${i}`,
            start: exams[i].timeEnd,
            end: next.timeStart,
            durationMin: nextStart - curEnd,
            kind: 'relax',
            title: tx.resetBetweenExams,
            subtitle: tx.nextExamSub(next.courseCode, next.room),
          });
        }
      }
    }
    const lastEnd = exams[exams.length - 1].timeEnd;
    const ciStartMin = parseClockToMin(lastEnd);
    const ciEndMin = Math.min(23 * 60 + 59, Math.max(ciStartMin + 20, 20 * 60));
    if (ciEndMin > ciStartMin) {
      blocks.push({
        id: `${date}-ci`,
        start: lastEnd,
        end: formatMinToClock(ciEndMin),
        durationMin: ciEndMin - ciStartMin,
        kind: 'checkin',
        title: tx.postExamDecomp,
        subtitle: tx.examsCompletedSub(exams.length),
      });
    }
    return blocks;
  }

  const cfg = exams[0];
  const examBlock = examBlocks[0];
  const startMin = parseClockToMin(cfg.timeStart);
  const endMin = parseClockToMin(cfg.timeEnd);

  if (startMin < 12 * 60) {
    const blocks: ScheduleBlock[] = [examBlock];
    let cursor = Math.max(endMin, 10 * 60);
    const pushIfValid = (
      id: string,
      s: number,
      e: number,
      kind: ScheduleBlock['kind'],
      title: string,
      subtitle: string
    ) => {
      const start = Math.max(cursor, s);
      if (e > start) {
        blocks.push({
          id,
          start: formatMinToClock(start),
          end: formatMinToClock(e),
          durationMin: e - start,
          kind,
          title,
          subtitle,
        });
        cursor = e;
      }
    };
    const m1End = Math.min(23 * 60 + 59, cursor + 30);
    if (cursor < 12 * 60 + 30) {
      pushIfValid(`${date}-m1`, cursor, m1End, 'meal', tx.postExamBreakfast, tx.takeBreathSub(cfg.courseCode));
    }
    pushIfValid(`${date}-r1`, 10 * 60 + 30, 12 * 60 + 30, 'relax', tx.recoveryRest, tx.closeNotesSub);
    pushIfValid(`${date}-m2`, 12 * 60 + 30, 13 * 60 + 30, 'meal', tx.lunchBreak, tx.wellEarnedSub);
    pushIfValid(`${date}-r2`, 13 * 60 + 30, 19 * 60 + 15, 'relax', tx.freeAfternoon, tx.enjoyBreakSub);
    pushIfValid(`${date}-m3`, 19 * 60 + 15, 20 * 60 + 15, 'meal', tx.dinner, tx.noTimersSub);
    pushIfValid(`${date}-ci`, 20 * 60 + 15, 22 * 60, 'checkin', tx.endWrapUp, tx.quickReflectSub);
    return blocks;
  }

  const isLateAfternoon = startMin >= 15 * 60 + 30;
  const blocks: ScheduleBlock[] = [];
  const pushBefore = (
    id: string,
    s: number,
    e: number,
    extra: Omit<ScheduleBlock, 'id' | 'start' | 'end' | 'durationMin'>
  ) => {
    const end = Math.min(e, startMin);
    if (end > s) {
      blocks.push({
        id,
        start: formatMinToClock(s),
        end: formatMinToClock(end),
        durationMin: end - s,
        ...extra,
      });
    }
  };

  pushBefore(`${date}-m1`, 10 * 60, 10 * 60 + 30, {
    kind: 'meal',
    title: tx.breakfast,
    subtitle: tx.calmStartSub,
  });

  // The recap never runs up to the exam: half an hour stays free to get there.
  const recapEnd = startMin - 30;
  if (warmUp[0]) {
    pushBefore(`${date}-wu1`, 10 * 60 + 30, Math.min(12 * 60 + 30, recapEnd), {
      kind: 'study',
      courseId: cfg.courseId,
      ...warmUp[0],
      subtitle: tx.lightFinalRecallSub,
      purpose: 'exam-warmup',
    });
  }

  pushBefore(`${date}-m2`, 12 * 60 + 30, 13 * 60 + 30, {
    kind: 'meal',
    title: tx.lunchBreak,
    subtitle: tx.eatWellSub(cfg.room),
  });

  if (isLateAfternoon && warmUp[1]) {
    pushBefore(`${date}-wu2`, 13 * 60 + 30, 14 * 60 + 45, {
      kind: 'study',
      courseId: cfg.courseId,
      ...warmUp[1],
      subtitle: tx.quickOutlineSub,
      purpose: 'exam-warmup',
    });
    pushBefore(`${date}-r1`, 14 * 60 + 45, startMin, {
      kind: 'relax',
      title: tx.transitReset,
      subtitle: tx.headToSub(cfg.room),
    });
  } else {
    pushBefore(`${date}-r1`, startMin <= 12 * 60 + 30 ? recapEnd : 13 * 60 + 30, startMin, {
      kind: 'relax',
      title: tx.transitReset,
      subtitle: tx.arriveEarlySub,
    });
  }

  blocks.push(examBlock);

  let cursor = endMin;
  const pushAfter = (
    id: string,
    s: number,
    e: number,
    kind: ScheduleBlock['kind'],
    title: string,
    subtitle: string
  ) => {
    const start = Math.max(cursor, s);
    const end = Math.min(23 * 60 + 59, e);
    if (end > start) {
      blocks.push({
        id,
        start: formatMinToClock(start),
        end: formatMinToClock(end),
        durationMin: end - start,
        kind,
        title,
        subtitle,
      });
      cursor = end;
    }
  };

  pushAfter(`${date}-r2`, endMin, 19 * 60 + 15, 'relax', tx.postExamShort, tx.breatheDoneSub(cfg.courseCode));
  pushAfter(`${date}-m3`, 19 * 60 + 15, 20 * 60 + 15, 'meal', tx.dinnerBreak, tx.celebrateSub(cfg.courseCode));
  pushAfter(`${date}-ci`, 20 * 60 + 15, 22 * 60, 'checkin', tx.decompressCheckin, tx.logExamFeltSub);

  return blocks;
}

export function isBlockCurrentNow(dateStr: string, start: string, end: string, now = new Date()): boolean {
  if (dateStr !== getTodayDateStr(now)) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return nowMin >= sh * 60 + sm && nowMin < eh * 60 + em;
}
