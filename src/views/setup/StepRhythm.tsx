import { fmt, useI18n } from '../../i18n';
import { Choice } from './Choice';
import { duration } from './format';
import type { StepProps } from './SetupView';

const BLOCKS = [30, 60, 90, 120];
/** The last one is the most a day can hold, shown as « 4 h ou plus ». */
const MAXIMUMS = [60, 120, 180, 360];

/** The usual answers, with the present one when it is another. */
const withPresent = (usual: number[], now: number) => (usual.includes(now) ? usual : [...usual, now].sort((a, b) => a - b));

export function StepRhythm({ draft: { profile }, onProfile }: StepProps) {
  const { t } = useI18n();
  const f = t.setup.rhythm;
  const max = profile.maxDailyStudyMin;
  const maximums: { value: number | null; label: string }[] = (max === null ? MAXIMUMS : withPresent(MAXIMUMS, max)).map((value) => ({
    value,
    label: value === 360 ? fmt(f.orMore, { time: duration(240) }) : duration(value),
  }));
  if (max === null) maximums.push({ value: null, label: f.noMax });
  return (
    <>
      <Choice
        label={f.best} chosen={[profile.bestMoment]} onChoose={(bestMoment) => onProfile({ bestMoment })}
        options={(['morning', 'afternoon', 'evening'] as const).map((value) => ({ value, label: f.moments[value] }))}
      />
      <Choice
        label={f.focus} chosen={[profile.blockMin]} onChoose={(blockMin) => onProfile({ blockMin })}
        options={withPresent(BLOCKS, profile.blockMin).map((value) => ({ value, label: duration(value) }))}
      />
      <Choice label={f.max} chosen={[max]} onChoose={(maxDailyStudyMin) => onProfile({ maxDailyStudyMin })} options={maximums} />
    </>
  );
}
