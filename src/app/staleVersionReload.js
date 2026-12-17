const RELOAD_KEY = 'timeline_version_reload_at';
const MIN_INTERVAL_MS = 30000;

/**
 * A new version replaces the files of the one before: a page left open cannot load its screens any more. It is opened
 * again, with the new version — once, so that a person without network does not stay in a loop.
 */
export function reloadOnStaleVersion({ target = window, storage = window.sessionStorage, reload = () => window.location.reload(), now = Date.now } = {}) {
  target.addEventListener('vite:preloadError', (event) => {
    try {
      if (now() - Number(storage.getItem(RELOAD_KEY) || 0) < MIN_INTERVAL_MS) return;
      storage.setItem(RELOAD_KEY, String(now()));
    } catch {
      // Without storage it is not known whether it was already tried
      return;
    }
    event.preventDefault();
    reload();
  });
}
