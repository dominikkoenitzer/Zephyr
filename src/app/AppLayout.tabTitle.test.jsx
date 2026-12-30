import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

vi.mock('virtual:pwa-register', () => ({ registerSW: () => () => {} }));

const { default: AppLayout } = await import('./AppLayout');
const { usePageMeta } = await import('../hooks/usePageMeta');
const { ROUTE_META } = await import('../routes/meta');
const { localStorageService } = await import('../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let router;

const Tasks = () => {
  usePageMeta(ROUTE_META['/tasks']);
  return <p>Tasks</p>;
};
const Help = () => {
  usePageMeta(ROUTE_META['/help']);
  return <p>Help</p>;
};

const render = (path) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  router = createMemoryRouter(
    [{ element: <AppLayout />, children: [{ path: 'tasks', element: <Tasks /> }, { path: 'help', element: <Help /> }] }],
    { initialEntries: [path] }
  );
  act(() => root.render(<RouterProvider router={router} />));
};

// A made-up session with `timeLeft` seconds to go.
const storeTimer = ({ timeLeft = 900, isRunning = true, isBreak = false } = {}) =>
  localStorageService.saveTimerState({
    timeLeft, isRunning, isBreak, pomodorosCompleted: isBreak ? 1 : 0,
    workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: isBreak ? 300 : 1500, longBreak: false, focusTask: null, actedAt: 1,
  });

const seconds = (n) => act(() => vi.advanceTimersByTime(n * 1000));

describe('the browser tab while a session runs and another page is open', { timeout: 30_000 }, () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView ??= () => {};
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 27, 10, 0));
    document.title = 'Zephyr';
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('carries the countdown, as the Focus page does', () => {
    storeTimer();
    render('/tasks');
    expect(document.title).toBe('15:00 · Focus | Zephyr');
    seconds(1);
    expect(document.title).toBe('14:59 · Focus | Zephyr');
  });

  it('keeps it on the next page', async () => {
    storeTimer();
    render('/tasks');
    await act(() => router.navigate('/help'));
    expect(container.textContent).toContain('Help');
    expect(document.title).toBe('15:00 · Focus | Zephyr');
  });

  it('says Break on a break', () => {
    storeTimer({ timeLeft: 240, isBreak: true });
    render('/help');
    expect(document.title).toBe('04:00 · Break | Zephyr');
  });

  it('gives the page its own title back on pause', () => {
    storeTimer();
    render('/tasks');
    act(() => storeTimer({ timeLeft: 900, isRunning: false }));
    expect(document.title).toBe('Tasks | Zephyr');
  });

  it('follows a pause, a resume and a second pause', () => {
    storeTimer();
    render('/tasks');
    act(() => storeTimer({ timeLeft: 900, isRunning: false }));
    expect(document.title).toBe('Tasks | Zephyr');
    act(() => storeTimer({ timeLeft: 900 }));
    expect(document.title).toBe('15:00 · Focus | Zephyr');
    act(() => storeTimer({ timeLeft: 880, isRunning: false }));
    expect(document.title).toBe('Tasks | Zephyr');
  });

  it('gives the page its own title back when the session ends', () => {
    storeTimer({ timeLeft: 3 });
    render('/help');
    expect(document.title).toBe('00:03 · Focus | Zephyr');
    seconds(4);
    expect(localStorageService.getTimerState().isRunning).toBe(false);
    expect(document.title).toBe('Help & FAQ | Zephyr');
  });

  it('leaves the page its own title with no session running', () => {
    storeTimer({ timeLeft: 900, isRunning: false });
    render('/tasks');
    expect(document.title).toBe('Tasks | Zephyr');
  });
});
