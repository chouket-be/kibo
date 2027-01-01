/** Which file suits this computer. A phone, a tablet, a Chromebook or a doubt open the web version. */
export function device(agent, touchPoints) {
  if (/Android|iPhone|iPad|iPod|CrOS/.test(agent)) return 'web';
  // An iPad presents itself as a Mac, but with a touch screen.
  if (/Macintosh/.test(agent)) return touchPoints > 1 ? 'web' : 'mac';
  if (/Windows/.test(agent)) return 'win';
  return /Linux/.test(agent) ? 'linux' : 'web';
}

/** The files of the latest release; `desktop/package.json` gives them these names. */
export const DOWNLOADS = { win: 'Tiwi-Setup.exe', mac: 'Tiwi.dmg', linux: 'Tiwi.AppImage' };
