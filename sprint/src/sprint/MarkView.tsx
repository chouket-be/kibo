import { RichContent, RichInline } from '../components/RichContent';
import type { Mark } from './api';

const MISTAKES: Record<string, string> = { concept: 'notion', calculation: 'calcul', method: 'méthode', incomplete: 'incomplet', misread: 'question mal lue', wording: 'formulation' };

export function MarkView({ mark }: { mark: Mark }) {
  return (
    <div className="mark">
      <div className={`mark-score ${mark.score >= 0.7 ? 'ok' : mark.score >= 0.4 ? 'warn' : 'bad'}`}>
        {mark.got} / {mark.points} pt{mark.help ? ' · avec aide' : ''}{mark.mistake !== 'none' ? ` · ${MISTAKES[mark.mistake] ?? mark.mistake}` : ''}
      </div>
      <RichContent markdown={mark.feedback} />
      <ul>
        {mark.criteria.map((c, i) => (
          <li key={i}>
            <strong>{c.got}/{c.points}</strong> <RichInline text={c.text} /> <span className="muted"><RichInline text={c.comment} /></span>
          </li>
        ))}
      </ul>
      <details>
        <summary>Réponse type</summary>
        <RichContent markdown={mark.modelAnswer} />
      </details>
    </div>
  );
}
