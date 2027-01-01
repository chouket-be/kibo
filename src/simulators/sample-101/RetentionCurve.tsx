import { useMemo, useState } from 'react';
import { Controls, Note, Predict, Sim, Slider } from '../kit';

export function RetentionCurve() {
  const [days, setDays] = useState(2);
  const [stability, setStability] = useState(4);
  const [attempt, setAttempt] = useState(0);
  const recall = Math.exp(-days / stability);
  const curve = useMemo(() => Array.from({ length: 121 }, (_, i) =>
    `${52 + i * 4},${184 - 160 * Math.exp(-i / (10 * stability))}`
  ).join(' '), [stability]);
  const result = `After ${days} ${days === 1 ? 'day' : 'days'}, predicted recall is ${(100 * recall).toFixed(1)}%.`;
  return (
    <Sim title="The forgetting curve" intro="Change one quantity at a time. This model illustrates recall, not your personal score."
      onReset={() => { setDays(2); setStability(4); setAttempt(n => n + 1); }}>
      <Predict key={attempt} q="What happens if both the delay and stability double?"
        options={['Recall falls', 'Recall stays the same', 'Recall rises']} answer={1}
        why="The ratio $t/S$ stays constant. Compare 2 days at stability 4 with 4 days at stability 8." />
      <Controls>
        <Slider label="Delay in days (t)" min={0} max={12} value={days} onChange={setDays} />
        <Slider label="Stability in days (S)" min={1} max={12} value={stability} onChange={setStability} />
      </Controls>
      <svg className="sim-svg" viewBox="0 0 560 236" role="img" aria-label={`Recall decreases exponentially with delay. ${result}`}>
        <g fill="currentColor" fontSize="14">
          <text x="52" y="16">Recall</text>
          {[0, 50, 100].map(p => <g key={p} transform={`translate(52 ${184 - 1.6 * p})`}>
            <text x="-6" y="5" textAnchor="end">{p}%</text>
            <path d="M0 0H480" stroke="var(--cq-tiwi-grid)" />
          </g>)}
          {[0, 3, 6, 9, 12].map(t => <text key={t} x={52 + 40 * t} y="204" textAnchor="middle">{t}</text>)}
          <text x="292" y="228" textAnchor="middle">Delay (days)</text>
        </g>
        <polyline points={curve} stroke="var(--cq-tiwi-series-1)" strokeWidth="2.5" fill="none" />
        <path d={`M52 ${184 - recall * 160} H${52 + days * 40} V184`} stroke="currentColor" strokeDasharray="4 4" fill="none" />
        <circle cx={52 + days * 40} cy={184 - recall * 160} r="6" fill="var(--cq-tiwi-point-active)" stroke="currentColor" />
      </svg>
      <Note>{result} {days === 0 ? 'With no delay, recall starts at 100% for every stability.' : `The delay is ${(days / stability).toFixed(2)} times the stability.`}</Note>
    </Sim>
  );
}
