import { RichContent, RichInline } from '../components/RichContent';
import { fmt, useI18n } from '../i18n';
import type { Mark } from './types';

export function MarkView({ mark, answer }: { mark: Mark; answer?: string }) {
  const { t } = useI18n();
  const mistake = mark.mistake === 'none' ? '' : (t.exercise.mistake as Record<string, string>)[mark.mistake] ?? mark.mistake;
  return (
    <div className="tiwi-callout tiwi-ex tiwi-correction">
      <strong>
        {fmt(t.exercise.points, { got: mark.got, points: mark.points })}
        {mark.help ? ` · ${t.exercise.withHelp}` : ''}
        {mistake ? ` · ${mistake}` : ''}
      </strong>
      <strong>{t.exercise.onYourAnswer}</strong>
      <RichContent markdown={mark.feedback} />
      <ul>
        {mark.criteria.map((c, i) => (
          <li key={i}>
            <strong>{c.got}/{c.points}</strong> <RichInline text={c.text} /> <span className="kb-caption"><RichInline text={c.comment} /></span>
          </li>
        ))}
      </ul>
      {answer && (
        <details>
          <summary>{t.exercise.yourAnswer}</summary>
          <RichContent markdown={answer} />
        </details>
      )}
      <details>
        <summary>{t.exercise.modelAnswer}</summary>
        <RichContent markdown={mark.modelAnswer} />
      </details>
    </div>
  );
}
