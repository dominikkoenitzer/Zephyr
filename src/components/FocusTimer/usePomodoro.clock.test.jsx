import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('../../services/notificationService', async (importOriginal) => {
  const { notificationService: real } = await importOriginal();
  return {
    notificationService: {
      allows: real.allows.bind(real), createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn(),
    },
  };
});

const { usePomodoro } = await import('./usePomodoro');
const { localStorageService } = await import('../../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let timer;

const Harness = () => {
  timer = usePomodoro();
  return null;
};

const mount = (path = '/focus') => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Harness />
      </MemoryRouter>
    );
  });
};

const seconds = (n) => act(() => vi.advanceTimersByTime(n * 1000));

const jumpClock = (ms) => vi.setSystemTime(Date.now() + ms);

describe('usePomodoro with the clock moved while a session runs', { timeout: 30_000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('adds no time when the clock is set back an hour', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(300);
    jumpClock(-3_600_000);
    seconds(1);

    expect(timer.timeLeft).toBe(1199);
    expect(document.title).toBe('19:59 · Focus | Zephyr');
    expect(localStorageService.getTimerState().timeLeft).toBe(1199);

    seconds(1199);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
    expect(timer.isBreak).toBe(true);
  });

  it('adds no time when the clock is set back twice, with a tick between', () => {
    mount();
    act(() => timer.toggleTimer());
    jumpClock(-600_000);
    seconds(1);
    jumpClock(-600_000);
    seconds(1);
    expect(timer.timeLeft).toBe(1498);
    seconds(1498);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });

  it('counts the time asleep, so a wake after the end finishes the session', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    jumpClock(600_000);
    seconds(1);
    expect(timer.timeLeft).toBe(1500 - 661);
    jumpClock(3_600_000);
    seconds(1);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });

  it('ends the session when the clock is set forward past its end', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(10);
    jumpClock(3_600_000);
    seconds(1);
    expect(timer.timeLeft).toBe(300);
    expect(timer.isBreak).toBe(true);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });
});
