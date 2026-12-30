import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const { default: TopBar } = await import('./TopBar');
const { default: PomodoroTimer } = await import('../FocusTimer/PomodoroTimer');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const press = (el, key) =>
  act(() => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const bell = () => container.querySelector('button[aria-controls]');
const fullScreenButton = () => container.querySelector('button[aria-label="Full screen"], button[title^="Full screen"]');
const fullScreenTimer = () => document.querySelector('[data-fullscreen-timer]');

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/focus']}>
        <TopBar onSearchClick={() => {}} />
        <main><PomodoroTimer /></main>
      </MemoryRouter>
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
});

describe('Escape with the notices panel open under the full-screen timer', () => {
  it('leaves full screen only, and the next Escape closes the panel and focuses the bell', () => {
    act(() => bell().click());
    expect(bell().getAttribute('aria-expanded')).toBe('true');
    // Tab to the full-screen button and press Enter: no mousedown reaches the panel's outside-click handler.
    const button = fullScreenButton();
    expect(button).not.toBeNull();
    act(() => button.focus());
    act(() => button.click());
    expect(fullScreenTimer()).not.toBeNull();

    press(document.activeElement, 'Escape');
    expect(fullScreenTimer()).toBeNull();
    expect(bell().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(fullScreenButton());

    press(document.activeElement, 'Escape');
    expect(bell().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(bell());
  });
});
