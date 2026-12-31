interface KiboMarkProps {
  height?: number;
  className?: string;
  label?: string;
}

/**
 * Locked Kibo mark — Piste C ("K Pupitre", Chouket Desk lineage).
 * Uses --cq-kibo-mark-a / --cq-kibo-mark-b from carnet.css.
 */
export function KiboMark({ height = 22, className, label = 'Kibo' }: KiboMarkProps) {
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
        fill="var(--cq-kibo-mark-a, var(--cq-brand-petrol))"
        d="M0 11Q0 0 11 0H23V33H67Q82 33 82 18V0H105V19C105 39 89 56 67 56H23L0 69Z"
      />
      <path
        fill="var(--cq-kibo-mark-b, var(--cq-brand-copper))"
        d="M0 69L23 56H67C89 56 105 73 105 93V112H82V94Q82 79 67 79H23V112H11Q0 112 0 101Z"
      />
    </svg>
  );
}
