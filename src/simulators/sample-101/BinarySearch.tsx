import { useId, useState } from 'react';
import { Note, Predict, Sim, useStepper } from '../kit';
import { binarySearch, SearchStep } from './searchTrace';

const VALUES = [3, 8, 13, 21, 34, 42, 55, 68, 79];
const TARGET = '42';
const OUTCOMES: SearchStep['outcome'][] = ['found', 'right', 'left'];

const range = (from: number, to: number) => (from === to ? `index ${from}` : `indices ${from} to ${to}`);

function explain(values: readonly number[], target: number, { low, high, mid, outcome }: SearchStep) {
  const at = `The value at index ${mid} is ${values[mid]}`;
  if (outcome === 'found') return `${at}, equal to ${target}. The search stops.`;
  return outcome === 'right'
    ? `${at}, smaller than ${target}. Discard ${range(low, mid)}.`
    : `${at}, larger than ${target}. Discard ${range(mid, high)}.`;
}

/** `values` must be integers sorted in ascending order. */
export function BinarySearch({ values = VALUES }: { values?: readonly number[] }) {
  const inputId = useId();
  const [draft, setDraft] = useState(TARGET);
  const [attempt, setAttempt] = useState(0);
  const target = Number(draft);
  const valid = draft.trim() !== '' && Number.isSafeInteger(target);
  const steps = valid ? binarySearch(values, target) : [];
  const key = `${draft}|${values.join()}`;
  const { i, set, bar } = useStepper(steps.length + 1, key, 900);

  const next = steps[i];
  const last = steps[i - 1];
  const done = valid && !next;
  const hit = done && last?.outcome === 'found';
  // Bounds still possible after the i comparisons shown.
  const low = next ? next.low : last ? (last.outcome === 'right' ? last.mid + 1 : last.low) : 0;
  const high = next ? next.high : last ? (last.outcome === 'left' ? last.mid - 1 : last.high) : values.length - 1;
  const role = (k: number) => {
    if (hit) return k === last.mid ? 'found' : 'discarded';
    if (k < low || k > high) return 'discarded';
    return k === next?.mid ? 'mid' : 'kept';
  };
  const conclusion = hit
    ? `Found: ${target} is at index ${last.mid} after ${i} ${i === 1 ? 'comparison' : 'comparisons'}.`
    : `Absent: ${target} is not in the array. The interval is empty (low ${low} > high ${high}) after ${i} ${i === 1 ? 'comparison' : 'comparisons'}. Every discarded value was on the wrong side of a comparison in a sorted array.`;

  return (
    <Sim title="Binary search" intro="Each comparison with the middle value of a sorted array discards the part that cannot hold the target."
      onReset={() => { setDraft(TARGET); set(0); setAttempt(n => n + 1); }}>
      <div className="sim-row">
        <label className="lbl" htmlFor={inputId}>Target</label>
        <input id={inputId} type="number" step="1" value={draft} aria-invalid={!valid} onChange={(e) => setDraft(e.target.value)} />
      </div>
      <div className="sim-scroll">
        <table className="sim-table">
          <caption>Sorted array</caption>
          <tbody>
            <tr><th scope="row">Index</th>{values.map((_, k) => <td key={k} className="m">{k}</td>)}</tr>
            <tr><th scope="row">Value</th>{values.map((v, k) => <td key={k} className="m">{v}</td>)}</tr>
            {valid && <tr><th scope="row">State</th>{values.map((_, k) => {
              const r = role(k);
              return <td key={k} className={r === 'mid' ? 'hl' : r === 'found' ? 'ok' : r === 'discarded' ? 'muted' : undefined}>{r}</td>;
            })}</tr>}
          </tbody>
        </table>
      </div>
      {!valid ? <Note tone="warn">Enter a whole number to search for.</Note> : (
        <>
          {next && <Predict key={`${attempt}|${key}|${i}`} q={`Search interval: ${range(next.low, next.high)}. The middle is index ${next.mid}, value ${values[next.mid]}. What happens when it is compared with ${target}?`}
            options={['Found, stop', 'Keep the right side', 'Keep the left side']} answer={OUTCOMES.indexOf(next.outcome)} why={explain(values, target, next)} />}
          {bar}
          <Note tone={done ? (hit ? 'ok' : 'bad') : undefined}>
            {done ? conclusion : last ? explain(values, target, last) : 'No comparison yet. Predict, then press Next step.'}
          </Note>
          <div className="sim-scroll">
            <table className="sim-table">
              <caption>Trace (printing shows every comparison)</caption>
              <thead><tr>{['Step', 'low', 'high', 'mid', 'Value at mid', 'Decision'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>
                {steps.map((s, k) => (
                  <tr key={k} className={k < i ? undefined : 'bs-later'}>
                    <td className="m">{k + 1}</td><td className="m">{s.low}</td><td className="m">{s.high}</td><td className="m">{s.mid}</td><td className="m">{values[s.mid]}</td>
                    <td>{explain(values, target, s)}</td>
                  </tr>
                ))}
                <tr className={done ? undefined : 'bs-later'}>
                  <th scope="row">Result</th>
                  <td colSpan={5}>{steps.at(-1)?.outcome === 'found' ? `Found at index ${steps.at(-1)!.mid}.` : 'Absent: the interval becomes empty.'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </Sim>
  );
}
