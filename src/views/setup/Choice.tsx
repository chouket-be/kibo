import { useId } from 'react';

interface ChoiceProps<T extends string | number | null> {
  label: string;
  options: { value: T; label: string; /** When the label alone is not enough, such as one letter. */ name?: string }[];
  chosen: T[];
  onChoose: (value: T) => void;
  /** Seven days on one line. */
  days?: boolean;
}

/** One or several answers among a few, as buttons. */
export function Choice<T extends string | number | null>({ label, options, chosen, onChoose, days }: ChoiceProps<T>) {
  const id = useId();
  return (
    <div className="kb-setup-field" role="group" aria-labelledby={id}>
      <span className="kibo-label" id={id}>{label}</span>
      <div className={days ? 'kb-setup-days' : 'kb-setup-choices'}>
        {options.map((o) => (
          <button key={String(o.value)} type="button" aria-label={o.name} aria-pressed={chosen.includes(o.value)} onClick={() => onChoose(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
