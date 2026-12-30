import { LOGOS, type LogoName } from '../../../src/components/logos';

/** Decoration only: the name of the service is always written next to it. */
export function ServiceLogo({ name }: { name: LogoName }) {
  const logo: { color: string; path: string; evenOdd?: true } = LOGOS[name];
  return (
    <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true" focusable="false" fill={logo.color} style={{ verticalAlign: '-0.15em', flex: 'none' }}>
      <path d={logo.path} fillRule={logo.evenOdd ? 'evenodd' : undefined} />
    </svg>
  );
}
