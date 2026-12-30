import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

vi.mock('virtual:pwa-register', () => ({ registerSW: () => () => {} }));

const { default: AppLayout } = await import('./AppLayout');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const Page = () => <button type="button" data-origin>Start here</button>;

const key = (init) =>
  act(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));
const tick = () => act(() => new Promise((done) => setTimeout(done, 0)));
const origin = () => container.querySelector('[data-origin]');
const openDialogs = () => [...document.querySelectorAll('[role="dialog"]')];

beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {};
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const router = createMemoryRouter([{ element: <AppLayout />, children: [{ index: true, element: <Page /> }] }]);
  act(() => root.render(<RouterProvider router={router} />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
});

describe('the palette opened over the keyboard map', () => {
  it('hands focus back to where the map was opened from', async () => {
    act(() => origin().focus());
    key({ key: '?' });
    await tick();
    expect(openDialogs().map((d) => d.textContent)).toEqual([expect.stringContaining('Keyboard shortcuts')]);

    key({ key: 'k', ctrlKey: true });
    await tick();
    expect(openDialogs()).toHaveLength(1);
    expect(document.activeElement.tagName).toBe('INPUT');

    key({ key: 'Escape' });
    await tick();
    await tick();
    expect(openDialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(origin());
  });

  it('does the same twice in a row', async () => {
    for (let round = 0; round < 2; round += 1) {
      act(() => origin().focus());
      key({ key: '?' });
      await tick();
      key({ key: 'k', ctrlKey: true });
      await tick();
      key({ key: 'Escape' });
      await tick();
      await tick();
      expect(document.activeElement).toBe(origin());
    }
  });

  it('does the same when the map itself was opened from the palette', async () => {
    act(() => origin().focus());
    key({ key: 'k', ctrlKey: true });
    await tick();
    const option = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('Keyboard shortcuts'));
    act(() => option.click());
    await tick();
    expect(openDialogs().map((d) => d.textContent)).toEqual([expect.stringContaining('Single keys work')]);

    key({ key: 'k', ctrlKey: true });
    await tick();
    key({ key: 'Escape' });
    await tick();
    await tick();
    expect(openDialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(origin());
  });

  it('still hands focus back from the map alone', async () => {
    act(() => origin().focus());
    key({ key: '?' });
    await tick();
    key({ key: 'Escape' });
    await tick();
    await tick();
    expect(openDialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(origin());
  });
});
