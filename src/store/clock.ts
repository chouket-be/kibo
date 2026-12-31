/** Seconds the window was in sight since the last answer, or since the page was opened. */
export function createClock(now: () => number = Date.now) {
  let since: number | null = now();
  let seen = 0;
  const lap = () => {
    if (since !== null) seen += now() - since;
    if (since !== null) since = now();
  };
  return {
    see(visible: boolean) {
      lap();
      since = visible ? now() : null;
    },
    reset() {
      seen = 0;
      if (since !== null) since = now();
    },
    take(): number {
      lap();
      const seconds = Math.round(seen / 1000);
      seen = 0;
      return seconds;
    },
  };
}
