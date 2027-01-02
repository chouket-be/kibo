import { fmt, useI18n } from '../i18n';
import { usePoll } from './usePoll';

interface Used {
  agent: 'gemini' | 'chatgpt' | 'claude';
  /** Percent left; null where the provider does not tell, or is not signed in. */
  window: number | null;
  week: number | null;
  /** Percent of the five-hour window one request took lately. */
  cost: { summary: number | null; chapter: number | null; question: number | null };
}

const NAMES = { gemini: 'Gemini', chatgpt: 'ChatGPT', claude: 'Claude' };

const useUsed = () => usePoll<Used>('/api/quota', 60_000)[0];

/** What is left of the student's own subscription, in the five hours and the week. */
export function UsageBars({ className = '' }: { className?: string }) {
  const { t } = useI18n();
  const used = useUsed();
  // Claude never tells: said once. Elsewhere, nothing read means nothing to show
  if (!used || (used.window === null && used.agent !== 'claude')) return null;
  const rows = [[t.usage.fiveHours, used.window], [t.usage.week, used.week]] as const;
  return (
    <div className={`kb-usage ${className}`} role="group" aria-label={t.usage.title}>
      <span className="kb-caption">{NAMES[used.agent]}{rows.some(([, left]) => left !== null) && ` · ${t.usage.remaining}`}</span>
      {used.window === null && <span className="kb-caption">{fmt(t.usage.unknown, { name: NAMES[used.agent] })}</span>}
      {rows.map(([label, left]) => left !== null && (
        <div key={label} className="kb-usage-row kb-caption">
          <span>{label}</span>
          <progress max={100} value={left} aria-label={`${label} : ${fmt(t.usage.left, { n: left })}`} />
          <span className="kb-num">{left} %</span>
        </div>
      ))}
    </div>
  );
}

/** Said before the student asks: what it would take of the five-hour window, from what was measured. */
export function Estimate({ kind, count = 1 }: { kind: keyof Used['cost']; count?: number }) {
  const { t } = useI18n();
  const used = useUsed();
  if (!used || used.window === null) return null;
  const cost = used.cost[kind];
  const total = cost === null ? null : Math.round(cost * count);
  return <p>{total === null ? t.usage.noEstimate : total < 1 ? t.usage.under : fmt(t.usage.about, { n: total })}</p>;
}
