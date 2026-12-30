const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);

let acted = false;

/** Whether the person has pressed a key or the pointer since the last navigation, so a page that arrives late can leave the focus with them. */
export const actedSinceNavigation = () => acted;

/** Keeps `actedSinceNavigation` for a router. The press that navigates comes before the navigation and does not count. */
export function watchArrival(router) {
  const mark = (event) => {
    if (!event.repeat && !MODIFIERS.has(event.key)) acted = true;
  };
  let key = router.state.location.key;
  acted = false;
  const unsubscribe = router.subscribe(({ location }) => {
    if (location.key === key) return;
    key = location.key;
    acted = false;
  });
  // Capture, so the press is marked before a handler of its own can navigate.
  window.addEventListener('pointerdown', mark, true);
  window.addEventListener('keydown', mark, true);
  // A screen reader presses with a click alone.
  window.addEventListener('click', mark, true);
  return () => {
    unsubscribe();
    window.removeEventListener('pointerdown', mark, true);
    window.removeEventListener('keydown', mark, true);
    window.removeEventListener('click', mark, true);
    acted = false;
  };
}
