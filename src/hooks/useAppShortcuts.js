import { useEffect, useRef } from 'react';
import { shortcutKey } from '../lib/utils';

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Is the keystroke aimed at a field the user is writing in? A closed Radix
 * select is a `button role="combobox"` whose typeahead takes letters as well.
 */
const isTyping = (target) =>
  !!target &&
  (TYPING_TAGS.has(target.tagName) ||
    target.isContentEditable ||
    target.getAttribute?.('role') === 'combobox');

/**
 * A Radix dialog, popover or select is open. Single-letter shortcuts stand
 * down while one is: inside a dialog, `t` belongs to whatever has focus.
 */
const isOverlayOpen = () =>
  !!document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="listbox"][data-state="open"]'
  );

/**
 * The full-screen timer is up. It sits above the Radix layer, so a palette or
 * sheet opened from there would land behind it and take the focus with it.
 * Every app shortcut, Ctrl+K included, stands down until it closes.
 */
const isFullScreenTimerOpen = () => !!document.querySelector('[data-fullscreen-timer]');

/**
 * The bell's notification panel is open. It is not a Radix overlay, so it
 * marks itself; every app shortcut stands down until Escape or a click
 * outside closes it, rather than acting on a page hidden behind it.
 */
const isNotificationPanelOpen = () => !!document.querySelector('[data-notification-panel]');

/**
 * Keys that only change what the next key types. `?` is Shift+/ in the US, and
 * `/` is Shift+7 in Switzerland, so the Shift on its way down must not disarm a
 * waiting `g`.
 */
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph']);

/** How long a `g` stays armed while you reach for the second key. */
const CHORD_MS = 1400;

/**
 * The app-wide keyboard map. Behaviour lives here; the printed list of what
 * exists lives in `src/lib/shortcuts.js`, so keep the two in step.
 *
 * Handlers are read through a ref so the listener is attached once and never
 * re-registers as the callbacks change identity between renders.
 *
 * @param {object} handlers
 * @param {() => void} handlers.onOpenPalette
 * @param {() => void} handlers.onOpenShortcuts
 * @param {() => void} handlers.onNewTask
 * @param {() => void} handlers.onToggleTheme
 * @param {(path: string) => void} handlers.onNavigate
 */
export function useAppShortcuts(handlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    let chordTimer = null;
    let chord = null;

    const clearChord = () => {
      chord = null;
      if (chordTimer) clearTimeout(chordTimer);
      chordTimer = null;
    };

    const armChord = () => {
      chord = 'g';
      if (chordTimer) clearTimeout(chordTimer);
      chordTimer = setTimeout(clearChord, CHORD_MS);
    };

    const onKeyDown = (event) => {
      const h = handlersRef.current;
      const mod = event.metaKey || event.ctrlKey;

      if (isFullScreenTimerOpen() || isNotificationPanelOpen()) return;

      // ⌘K / Ctrl+K works even inside a text field. That is the point of it.
      if (mod && !event.altKey && shortcutKey(event) === 'k') {
        event.preventDefault();
        clearChord();
        h.onOpenPalette();
        return;
      }

      if (MODIFIER_KEYS.has(event.key)) return;
      if (mod || event.altKey || event.repeat) return;
      if (isTyping(event.target) || isOverlayOpen()) return;

      const key = shortcutKey(event);

      if (chord === 'g') {
        const routes = {
          h: '/',
          t: '/tasks',
          f: '/focus',
          s: '/settings',
          '?': '/help',
          '/': '/help',
        };
        const path = routes[key];
        clearChord();
        if (path) {
          event.preventDefault();
          h.onNavigate(path);
        }
        return;
      }

      switch (key) {
        case '/':
          event.preventDefault();
          h.onOpenPalette();
          return;
        case '?':
          event.preventDefault();
          h.onOpenShortcuts();
          return;
        default:
          break;
      }

      switch (key) {
        case 'g':
          armChord();
          break;
        case 'n':
          event.preventDefault();
          h.onNewTask();
          break;
        case 't':
          event.preventDefault();
          h.onToggleTheme();
          break;
        default:
          break;
      }
    };

    document.addEventListener('keydown', onKeyDown);
    // Says the shortcuts can be pressed now; page load alone does not, because this runs after the first render.
    document.documentElement.dataset.shortcuts = 'ready';
    return () => {
      clearChord();
      document.removeEventListener('keydown', onKeyDown);
      delete document.documentElement.dataset.shortcuts;
    };
  }, []);
}

export default useAppShortcuts;
