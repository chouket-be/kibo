/** Which file suits this computer. A phone, a tablet, a Chromebook or a doubt open the web version. */
export function device(agent, touchPoints) {
  if (/Android|iPhone|iPad|iPod|CrOS/.test(agent)) return 'web';
  // An iPad presents itself as a Mac, but with a touch screen.
  if (/Macintosh/.test(agent)) return touchPoints > 1 ? 'web' : 'mac';
  if (/Windows/.test(agent)) return 'win';
  return /Linux/.test(agent) ? 'linux' : 'web';
}

const release = 'https://github.com/chouket-be/tiwi/releases/download/v2.6.1/';
export const DOWNLOADS = {
  win: release + 'Tiwi-Setup.exe',
  mac: release + 'Tiwi.dmg',
  linux: release + 'Tiwi.AppImage',
};
