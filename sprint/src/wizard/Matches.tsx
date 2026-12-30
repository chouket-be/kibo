import { useState } from 'react';
import type { ExamSetup } from '../types/setup';
import type { PlatformCourse } from '../utils/platform';

export interface Proposal {
  doubts: { card: string; link: string }[];
  others: PlatformCourse[];
}

/** What Kibo is not sure of: nothing is taken before the student ticks it. */
export function Matches({ proposal, cards, busy, onTake, onClose }: {
  proposal: Proposal; cards: ExamSetup[]; busy: boolean;
  onTake: (ticked: { card: string | null; link: string }[]) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const doubts = proposal.doubts.filter((d) => cards.some((c) => c.id === d.card && !c.links.length));
  const suggested = new Set(doubts.map((d) => picked[d.card] ?? d.link));
  const rest = proposal.others.filter((c) => !suggested.has(c.links[0]));
  const chosen = [
    ...doubts.filter((d) => ticked[d.card]).map((d) => ({ card: d.card, link: picked[d.card] ?? d.link })),
    ...rest.filter((c) => ticked[c.links[0]]).map((c) => ({ card: null, link: c.links[0] })),
  ];
  const tick = (key: string, on: boolean) => setTicked((t) => ({ ...t, [key]: on }));
  if (!doubts.length && !rest.length) return null;
  return (
    <section className="card">
      {doubts.length > 0 && <h2>Est-ce bien ces cours ?</h2>}
      {doubts.map((d) => (
        <div key={d.card} className="match">
          <input type="checkbox" aria-label="Prendre ce cours" checked={!!ticked[d.card]} onChange={(e) => tick(d.card, e.target.checked)} />
          <span>{cards.find((c) => c.id === d.card)?.title} →</span>
          <select className="grow" value={picked[d.card] ?? d.link} onChange={(e) => setPicked((p) => ({ ...p, [d.card]: e.target.value }))}>
            {proposal.others.map((c) => <option key={c.links[0]} value={c.links[0]}>{c.title}</option>)}
          </select>
        </div>
      ))}
      {rest.length > 0 && (
        <details open={!doubts.length}>
          <summary>Autres cours trouvés sur ton site ({rest.length})</summary>
          {rest.map((c) => (
            <label key={c.links[0]} className="match">
              <input type="checkbox" checked={!!ticked[c.links[0]]} onChange={(e) => tick(c.links[0], e.target.checked)} />
              {c.title}
            </label>
          ))}
        </details>
      )}
      <div className="row">
        <button type="button" className="btn" disabled={!chosen.length || busy} onClick={() => onTake(chosen)}>
          Télécharger {chosen.length > 1 ? `les ${chosen.length} cours cochés` : 'le cours coché'}
        </button>
        <button type="button" className="link-btn" onClick={onClose}>Aucun de ceux-là</button>
      </div>
    </section>
  );
}
