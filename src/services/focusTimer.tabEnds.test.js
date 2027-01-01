// A tab that ends part way through the writes that finish a focus session.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { finishExpiredPhase } from './focusTimer';
import { localStorageService } from './localStorage';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const START = new Date(2026, 9, 14, 9, 0).getTime();
const END = START + 1500 * 1000;

/** Lets the first `kept` writes through and drops every later one, as a tab that ends right after them. */
const endTabAfter = (kept) => {
  const setItem = Storage.prototype.setItem;
  let n = 0;
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
    n += 1;
    if (n <= kept) setItem.call(this, key, value);
  });
};

describe('a tab that ends between the writes that finish a focus session', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    vi.setSystemTime(END + 5000);
    localStorage.setItem('zephyr_timer_state', JSON.stringify({
      timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 1500, breakTime: 300,
      longBreakTime: 900, sessionTotal: 1500, lastSaved: START, actedAt: START,
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([0, 1, 2, 3, 4])('logs the session once on the next start when %s writes went through', (kept) => {
    const ended = endTabAfter(kept);
    finishExpiredPhase();
    ended.mockRestore();
    // The next start: the shell reads the saved timer again.
    finishExpiredPhase();
    const sessions = localStorageService.getFocusSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].date).toBe(new Date(END).toISOString());
    expect(localStorageService.getTimerState()).toMatchObject({ isBreak: true, pomodorosCompleted: 1 });
  });
});

describe('the streak of a session whose tab ended before the streak was written', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    vi.setSystemTime(END + 5000);
    localStorage.setItem('zephyr_focus_streak', JSON.stringify({ count: 3, lastDate: new Date(2026, 9, 13).toDateString() }));
    localStorage.setItem('zephyr_timer_state', JSON.stringify({
      timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 1500, breakTime: 300,
      longBreakTime: 900, sessionTotal: 1500, lastSaved: START, actedAt: START,
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([0, 1, 2, 3, 4])('counts the day once on the next start when %s writes went through', (kept) => {
    const ended = endTabAfter(kept);
    finishExpiredPhase();
    ended.mockRestore();
    finishExpiredPhase();
    expect(localStorageService.getFocusStreak()).toEqual({ count: 4, lastDate: new Date(END).toDateString() });
  });
});

describe('a logged session whose next phase the storage does not take', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();
    vi.setSystemTime(END + 5000);
    localStorage.setItem('zephyr_timer_state', JSON.stringify({
      timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 1500, breakTime: 300,
      longBreakTime: 900, sessionTotal: 1500, lastSaved: START, actedAt: START,
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('does not write the same streak again each time the shell looks', () => {
    const setItem = Storage.prototype.setItem;
    const written = [];
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === 'zephyr_timer_state') throw new DOMException('full', 'QuotaExceededError');
      written.push(key);
      setItem.call(this, key, value);
    });
    finishExpiredPhase();
    finishExpiredPhase();
    finishExpiredPhase();
    expect(written.filter((key) => key === 'zephyr_focus_streak')).toHaveLength(1);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });
});

describe('one session finished by two tabs on either side of midnight', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('counts the day of the logged session, not the later tab\'s', async () => {
    const { finishPhase } = await import('./focusTimer');
    localStorage.clear();
    vi.useFakeTimers();
    const first = new Date(2026, 9, 14, 23, 59, 50).getTime();
    const second = new Date(2026, 9, 15, 0, 0, 20).getTime();
    localStorage.setItem('zephyr_focus_streak', JSON.stringify({ count: 3, lastDate: new Date(2026, 9, 13).toDateString() }));
    const preset = { workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
    const phase = { isBreak: false, completed: 0, preset, selectedPreset: 'pomodoro', sessionTask: null };
    vi.setSystemTime(first);
    finishPhase({ ...phase, endedAt: first });
    vi.setSystemTime(second);
    finishPhase({ ...phase, endedAt: second });
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
    expect(localStorageService.getFocusStreak()).toEqual({ count: 4, lastDate: new Date(2026, 9, 14).toDateString() });
  });
});
