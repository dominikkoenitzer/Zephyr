import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/notificationService', async (importOriginal) => {
  const { notificationService: real } = await importOriginal();
  return {
    notificationService: {
      allows: real.allows.bind(real), createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn(),
    },
  };
});

const { default: Home } = await import('./Home');
const { usePomodoro } = await import('../components/FocusTimer/usePomodoro');
const { localStorageService } = await import('../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

// The Focus page as far as the timer goes: it answers what the link asks for.
const FocusPage = () => {
  usePomodoro();
  return <p>Focus page</p>;
};

const render = () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/focus" element={<FocusPage />} />
        </Routes>
      </MemoryRouter>
    )
  );
};

// A made-up focus session with ten minutes of its 25 gone.
const storeTimer = (isRunning) =>
  localStorageService.saveTimerState({
    timeLeft: 900, isRunning, isBreak: false, pomodorosCompleted: 0,
    workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500, longBreak: false, focusTask: null, actedAt: 1,
  });

const roundButton = () => container.querySelector('section[aria-labelledby="timer-title"] a.rounded-full');

describe('the round button on the dashboard timer card', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorageService.saveTasks([{ id: 'a1', title: 'Made-up task', completed: false, createdAt: '2026-10-27T08:00:00.000Z' }]);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  it('shows a Pause sign on a running session only when pressing it pauses', () => {
    storeTimer(true);
    render();
    const button = roundButton();
    const showsPause = Boolean(button.querySelector('svg.lucide-pause'));
    act(() => button.click());
    expect(container.textContent).toContain('Focus page');
    expect(localStorageService.getTimerState().isRunning).toBe(!showsPause);
  }, 20000);

  it('resumes a paused session when it shows a Play sign, as Resume in the sidebar does', () => {
    storeTimer(false);
    render();
    const button = roundButton();
    expect(button.querySelector('svg.lucide-play')).not.toBeNull();
    act(() => button.click());
    expect(container.textContent).toContain('Focus page');
    expect(localStorageService.getTimerState().isRunning).toBe(true);
    expect(localStorageService.getTimerState().timeLeft).toBeGreaterThan(890);
  }, 20000);

  it('names the press it makes for a screen reader', () => {
    storeTimer(false);
    render();
    expect(roundButton().getAttribute('aria-label')).toBe('Resume the timer');
  }, 20000);
});
