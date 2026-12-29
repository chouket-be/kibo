import type { BusyEvent, PersonalScheduleConfig, TermConfig } from '../term.config';

/** The student's timetable with these fixed events, or the usual defaults when they have none yet. */
export function personalScheduleFor(
  term: TermConfig,
  lang: 'en' | 'fr',
  busyEvents: BusyEvent[],
  commuteMin?: number
): PersonalScheduleConfig {
  const prev = term.personalSchedule;
  const early = term.schedulePreset === 'early';
  return {
    commuteMin:
      typeof commuteMin === 'number' && Number.isFinite(commuteMin)
        ? Math.max(0, Math.min(240, Math.round(commuteMin)))
        : prev?.commuteMin ?? 30,
    ...(prev?.commuteByCampus ? { commuteByCampus: prev.commuteByCampus } : {}),
    ...(prev?.campusTransfers ? { campusTransfers: prev.campusTransfers } : {}),
    ...(prev?.transitionMin !== undefined ? { transitionMin: prev.transitionMin } : {}),
    dayStart: prev?.dayStart ?? (early ? '08:00' : '08:30'),
    dayEnd: prev?.dayEnd ?? (early ? '19:30' : '22:00'),
    blockMin: prev?.blockMin ?? 90,
    breakMin: prev?.breakMin ?? 15,
    ...(prev?.maxDailyStudyMin !== undefined ? { maxDailyStudyMin: prev.maxDailyStudyMin } : {}),
    ...(prev?.bestMoment ? { bestMoment: prev.bestMoment } : {}),
    ...(prev?.restWeekdays ? { restWeekdays: prev.restWeekdays } : {}),
    meals: prev?.meals ?? [
      { start: '12:30', end: '13:30', title: lang === 'fr' ? 'Déjeuner' : 'Lunch' },
      { start: '19:00', end: '20:00', title: lang === 'fr' ? 'Dîner' : 'Dinner' },
    ],
    busyEvents,
  };
}
