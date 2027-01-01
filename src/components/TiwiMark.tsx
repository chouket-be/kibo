interface TiwiMarkProps {
  height?: number;
  className?: string;
  label?: string;
}

/**
 * Locked Tiwi mark — Piste C ("T Pupitre", Chouket Desk lineage).
 * Uses --cq-tiwi-mark-a / --cq-tiwi-mark-b from carnet.css.
 */
export function TiwiMark({ height = 22, className, label = 'Tiwi' }: TiwiMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 108 112"
      height={height}
      width={(height * 108) / 112}
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path
        fill="var(--cq-tiwi-mark-a, var(--cq-brand-petrol))"
        d="M0 12Q0 0 12 0H108V24H0Z"
      />
      <path
        fill="var(--cq-tiwi-mark-b, var(--cq-brand-copper))"
        d="M41 32H67V112L54 102L41 112Z"
      />
    </svg>
  );
}
