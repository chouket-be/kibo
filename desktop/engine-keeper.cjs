/** Keeps the engine running: started once however often it is asked for, and again after it stopped. */

/** The first start and three new ones: beyond that, something a restart does not mend. */
const MAX_STARTS = 4;
/** An engine that ran this long was working: its death starts a new count. */
const STABLE_MS = 60_000;

/**
 * `start(onExit)` resolves to `{ origin, stop }` and calls `onExit` if the engine stops by itself.
 * `onGiveUp(error)` is told once, when Kibo stops trying.
 */
function keepEngine({ start, onGiveUp, now = Date.now }) {
  let server = null;
  let starting = null;
  let stopped = false;
  let starts = 0;
  let since = 0;
  let told = false;

  const giveUp = (error) => {
    if (told || starts < MAX_STARTS) return;
    told = true;
    onGiveUp(error);
  };

  function launch() {
    if (server) return Promise.resolve(server);
    if (starting) return starting;
    starts++;
    let mine = null;
    starting = start((code) => {
      // An exit during the start is told by the start itself
      if (!mine || server !== mine) return;
      server = null;
      if (now() - since >= STABLE_MS) {
        starts = 0;
        told = false;
      }
      giveUp(new Error(`exit ${code}`));
    })
      .then(
        (got) => {
          since = now();
          return (server = mine = got);
        },
        (error) => {
          giveUp(error);
          throw error;
        }
      )
      .finally(() => (starting = null));
    return starting;
  }

  /** Kibo itself asks: at launch, at the first setup, after a reset. */
  const ensure = () => {
    stopped = false;
    return launch();
  };

  const state = () => (server ? 'ready' : starting ? 'starting' : 'absent');

  /** The window asks: a missing engine is started again, and the window is told to wait for it. */
  function wanted() {
    if (!server && !starting && !stopped && starts < MAX_STARTS) launch().catch(() => {});
    return state();
  }

  /** Before its files are moved, or before leaving: nothing starts it again. */
  async function stop() {
    stopped = true;
    // Nothing is waited for when nothing starts: a closing Kibo leaves no time for it
    if (starting) await starting.catch(() => {});
    const gone = server;
    server = null;
    starts = 0;
    told = false;
    await gone?.stop();
  }

  return { ensure, wanted, state, origin: () => server?.origin, stop };
}

module.exports = { keepEngine };
