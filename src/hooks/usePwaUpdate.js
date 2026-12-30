import { useEffect } from 'react';
import { toast } from 'sonner';
import { registerSW } from 'virtual:pwa-register';

/**
 * Register the service worker and offer the update rather than taking it.
 *
 * Zephyr is installable, so a session can be days old. Under the previous
 * `autoUpdate` the new worker claimed the page as soon as it was built, which
 * swaps the precache beneath a running app, and a lazily-loaded route requested
 * after that points at a filename the new manifest no longer has. Here the new
 * worker waits, and a toast hands the choice to the person using it.
 *
 * `registerSW` resolves to a no-op outside a service-worker context (dev
 * without `devOptions`, or a browser that has none), so this is safe to call
 * unconditionally.
 */
export function usePwaUpdate() {
  useEffect(() => {
    let updateSW;
    // Whether Reload was pressed in this tab, and whether the new worker already controls it.
    let pressed = false;
    let takenOver = false;

    const showUpdate = () => {
      // One offer at a time: the registration can report the same waiting worker twice.
      toast('A new version of Zephyr is ready', {
        id: 'pwa-update',
        description: 'Reload to pick it up. Your data is untouched either way.',
        duration: Infinity,
        action: {
          label: 'Reload',
          // `true` tells the waiting worker to take over; this tab reloads once it has.
          onClick: () => {
            pressed = true;
            if (takenOver) window.location.reload();
            else updateSW?.(true);
          },
        },
        cancel: { label: 'Later', onClick: () => {} },
      });
    };

    // A press in one tab hands every tab to the new worker; only the tab that pressed reloads.
    const onNeedReload = () => {
      takenOver = true;
      if (pressed) window.location.reload();
    };

    // The new worker no longer holds this build's page files, so a page asked for afterwards loads the new version.
    const onMissingFile = (event) => {
      if (!takenOver) return;
      event.preventDefault();
      window.location.reload();
    };
    window.addEventListener('vite:preloadError', onMissingFile);

    try {
      updateSW = registerSW({ immediate: true, onNeedRefresh: showUpdate, onNeedReload });
    } catch (error) {
      // A failed registration must never take the app down with it.
      console.error('Service worker registration failed:', error);
    }
    return () => window.removeEventListener('vite:preloadError', onMissingFile);
  }, []);
}

export default usePwaUpdate;
