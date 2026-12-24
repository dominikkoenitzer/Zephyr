import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import CommandPalette from '../CommandPalette/CommandPalette';
import ShortcutsDialog from './ShortcutsDialog';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let openPalette;

// The palette and the sheet wired the way AppLayout wires them.
function Shell() {
  const [palette, setPalette] = React.useState(false);
  const [sheet, setSheet] = React.useState(false);
  const back = React.useRef(null);
  React.useEffect(() => { openPalette = () => setPalette(true); }, []);
  return (
    <>
      <input aria-label="Add a task" />
      <CommandPalette
        open={palette}
        onOpenChange={setPalette}
        onNewTask={() => {}}
        onShowShortcuts={(el) => { back.current = el ?? null; setSheet(true); }}
      />
      <ShortcutsDialog open={sheet} onOpenChange={setSheet} returnFocusRef={back} />
    </>
  );
}

const tick = () => act(() => new Promise((r) => setTimeout(r, 0)));

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {};
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<MemoryRouter><Shell /></MemoryRouter>));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the keyboard map opened from the palette', () => {
  it('hands focus back to the field the palette was opened from', async () => {
    const field = container.querySelector('input[aria-label="Add a task"]');
    act(() => field.focus());
    act(() => openPalette());
    await tick();
    const option = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('Keyboard shortcuts'));
    act(() => option.click());
    await tick();
    act(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
    await tick();
    await tick();
    expect(document.activeElement).toBe(field);
  });
});
