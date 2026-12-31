import { LOGOS, type LogoName } from './logos';

/** Decoration only: the name of the service is always written next to it. */
export function ServiceLogo({ name }: { name: LogoName }) {
  const logo: { color: string; path: string; evenOdd?: true } = LOGOS[name];
  return (
    <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true" focusable="false" fill={logo.color} style={{ verticalAlign: '-0.15em', flex: 'none' }}>
      <path d={logo.path} fillRule={logo.evenOdd ? 'evenodd' : undefined} />
    </svg>
  );
}

/** Matches a cloud folder name or id to a usable service mark, or null if none is included. */
export function cloudLogoFor(nameOrId: string): LogoName | null {
  if (/dropbox/i.test(nameOrId)) return 'dropbox';
  if (/icloud/i.test(nameOrId)) return 'icloud';
  if (/google\s*drive|^drive$/i.test(nameOrId)) return 'drive';
  return null;
}
