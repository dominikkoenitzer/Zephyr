import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

vi.mock('virtual:pwa-register', () => ({ registerSW: () => () => {} }));

const { default: AppLayout } = await import('../app/AppLayout');
const { default: Home } = await import('./Home');
const { localStorageService } = await import('../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let router;

const Other = () => <p>Another page</p>;
const open = (path) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  router = createMemoryRouter(
    [{ element: <AppLayout />, children: [{ index: true, element: <Home /> }, { path: 'tasks', element: <Other /> }] }],
    { initialEntries: [path] },
  );
  act(() => root.render(<RouterProvider router={router} />));
};
const go = (path) => act(async () => { await router.navigate(path); });
// The cards as the first frame paints them, before any animation frame has run.
const cards = () => [...container.querySelectorAll('section[aria-labelledby]')];
const hidden = (el) => el.style.opacity === '0';
// Everything on the page that starts invisible: cards, stat tiles and the wrappers around them.
const invisible = () => [...container.querySelector('main').querySelectorAll('[style]')].filter(hidden);

describe('the dashboard on the first page of a visit', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView ??= () => {};
    localStorage.clear();
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  it('paints its cards at full strength at once', () => {
    open('/');
    expect(cards().length).toBeGreaterThan(0);
    expect(invisible()).toEqual([]);
  });

  it('does the same for a visitor with tasks, whose dashboard has more cards', () => {
    localStorageService.saveTasks([{ id: 'a1', title: 'Made-up task', completed: false, createdAt: '2026-10-27T08:00:00.000Z' }]);
    open('/');
    expect(cards().length).toBeGreaterThan(2);
    expect(container.querySelector('main a[href^="/tasks?view="]')).not.toBeNull();
    expect(invisible()).toEqual([]);
  });

  it('still brings the cards in when the dashboard is reached from another page', async () => {
    open('/tasks');
    await go('/');
    expect(cards().length).toBeGreaterThan(0);
    expect(cards().every(hidden)).toBe(true);
  });

  it('brings them in on a return to the dashboard after leaving it', async () => {
    open('/');
    await go('/tasks');
    await go('/');
    expect(cards().length).toBeGreaterThan(0);
    expect(cards().every(hidden)).toBe(true);
  });
});
