import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TopBar from './TopBar';
import ShortcutsDialog from '../Shortcuts/ShortcutsDialog';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const press = (el, key) =>
  act(() => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const tick = () => act(() => new Promise((done) => setTimeout(done, 0)));

const bell = () => container.querySelector('button[aria-controls]');
const view = () => container.querySelector('[data-view-shortcuts]');

// A page button that opens a dialog, pressed with Enter, which sends no mousedown to close the panel.
const Page = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-view-shortcuts onClick={() => setOpen(true)}>View shortcuts</button>
      <ShortcutsDialog open={open} onOpenChange={setOpen} />
    </>
  );
};

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter>
        <TopBar onSearchClick={() => {}} />
        <Page />
      </MemoryRouter>
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Escape with the notices panel open under a dialog', () => {
  it('closes the dialog only, and the next Escape closes the panel', async () => {
    act(() => bell().click());
    act(() => view().focus());
    act(() => view().click());
    await tick();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    press(document.activeElement, 'Escape');
    await tick();
    await tick();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(bell().getAttribute('aria-expanded')).toBe('true');

    press(document.activeElement, 'Escape');
    expect(bell().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(bell());
  });
});
