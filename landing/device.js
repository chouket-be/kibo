/** Which file suits this computer. A phone, a tablet, a Chromebook or a doubt open the web version. */
export function device(agent, touchPoints) {
  if (/Android|iPhone|iPad|iPod|CrOS/.test(agent)) return 'web';
  // An iPad presents itself as a Mac, but with a touch screen.
  if (/Macintosh/.test(agent)) return touchPoints > 1 ? 'web' : 'mac';
  if (/Windows/.test(agent)) return 'win';
  return /Linux/.test(agent) ? 'linux' : 'web';
}

// Keep the published Kibo installers until all three Tiwi replacements are available.
const release = 'https://github.com/chouket-be/tiwi/releases/download/v2.6.0/';
export const DOWNLOADS = {
  win: release + 'Kibo-Setup.exe',
  mac: release + 'Kibo.dmg',
  linux: release + 'Kibo.AppImage',
};
