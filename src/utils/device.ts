/**
 * On an iPhone or iPad, an app on the home screen does not see what Safari stored: it has to be added before
 * the first answer, not after.
 */
export function needsHomeScreen(device: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>, onHomeScreen: boolean): boolean {
  if (onHomeScreen) return false;
  return /iPhone|iPad|iPod/.test(device.userAgent) || (/Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1);
}

export const isOnHomeScreen = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
