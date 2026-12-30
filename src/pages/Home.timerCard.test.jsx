import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const { default: Home } = await import('./Home');
const { default: Sidebar } = await import('../components/Layout/Sidebar');
const { localStorageService } = await import('../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
const render = (el) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(el));
};

// A short break that waits to be started, as a finished session leaves it with automatic breaks off.
const waitingBreak = () =>
  localStorageService.saveTimerState({
    timeLeft: 300, isRunning: false, isBreak: true, pomodorosCompleted: 1,
    workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300, longBreak: false, focusTask: null, actedAt: 1,
  });

describe('the timer card on the dashboard', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorageService.saveTasks([{ id: 'a1', title: 'Made-up task', completed: false, createdAt: '2026-10-27T08:00:00.000Z' }]);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  it('shows the focus session its Start button begins when a break only waits, as the sidebar does', () => {
    waitingBreak();
    render(<MemoryRouter initialEntries={['/']}><Home /></MemoryRouter>);
    const card = container.querySelector('section[aria-labelledby="timer-title"]');
    const start = card.querySelector('a[aria-label="Start the timer"]');
    // The link starts focus: usePomodoro turns a waiting break into focus on `start=1`.
    expect(start.getAttribute('href')).toBe('/focus?start=1');
    expect(card.textContent).toContain('25:00');
    expect(card.textContent).not.toContain('05:00');
  }, 20000);

  it('agrees with the sidebar card for the same stored timer', () => {
    waitingBreak();
    render(<MemoryRouter initialEntries={['/']}><Home /></MemoryRouter>);
    const homeTime = container.querySelector('section[aria-labelledby="timer-title"] .tabular-nums').textContent;
    act(() => root.unmount());
    container.remove();
    render(<MemoryRouter initialEntries={['/tasks']}><Sidebar /></MemoryRouter>);
    const sideTime = [...container.querySelectorAll('aside p')].find((p) => /\d\d:\d\d/.test(p.textContent)).textContent;
    expect(homeTime).toBe(sideTime);
  }, 20000);
});
