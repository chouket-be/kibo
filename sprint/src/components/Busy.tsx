import { useEffect, useState } from 'react';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Something is happening: what, how far, and for how long already.
 * With `max` the bar fills; without, it moves until the answer comes.
 */
export function Busy({ label, value, max, usual }: { label: string; value?: number; max?: number; usual?: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const known = !!max && value !== undefined;
  const percent = known ? Math.round((value / max) * 100) : 0;
  return (
    <div className="busy" role="status">
      <div className="busy-line">
        <span className="busy-spin" aria-hidden />
        <span className="busy-label">{label}</span>
        {known && <span className="busy-count">{percent} %</span>}
      </div>
      <div className={`busy-bar ${known ? '' : 'moving'}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? percent : undefined} aria-label={label}>
        <i style={known ? { width: `${percent}%` } : undefined} />
      </div>
      <small>
        Depuis {clock(seconds)}
        {usual && ` · d’habitude ${usual}`}
      </small>
    </div>
  );
}
