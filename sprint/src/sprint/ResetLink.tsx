/** Inside the desktop app only: its main process takes this link and goes back to the first screen. */
export function ResetLink() {
  if (!/Electron/.test(navigator.userAgent)) return null;
  return <a className="link-btn" href="kibo://reset">Recommencer la configuration de Kibo</a>;
}
