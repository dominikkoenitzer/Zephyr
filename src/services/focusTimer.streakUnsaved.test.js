// A finished session whose day the storage does not take for the streak.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const { finishExpiredPhase } = await import('./focusTimer');
const { localStorageService, STORAGE_KEYS } = await import('./localStorage');
const { toast } = await import('sonner');

const START = new Date(2026, 9, 14, 9, 0).getTime();
const HOUR = 3_600_000;

let refused;
const runOut = (start) => {
  vi.setSystemTime(start);
  localStorageService.saveTimerState({
    timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 1500, breakTime: 300,
    longBreakTime: 900, sessionTotal: 1500, actedAt: start,
  });
  vi.setSystemTime(start + 1500 * 1000);
};

describe('a streak the storage does not take', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    refused = [STORAGE_KEYS.FOCUS_STREAK];
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (refused.includes(key)) throw new DOMException('full', 'QuotaExceededError');
      write.call(this, key, value);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is said in the words of a full storage, and the session is still logged', () => {
    runOut(START);
    finishExpiredPhase();
    expect(toast.error.mock.calls).toEqual([['Storage is full. Delete something and try again.']]);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });

  it('is said once when the timer is refused too and the shell looks every second', () => {
    runOut(START + HOUR);
    refused.push(STORAGE_KEYS.TIMER_STATE);
    finishExpiredPhase();
    finishExpiredPhase();
    finishExpiredPhase();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it('is not said when the streak is kept', () => {
    refused = [];
    runOut(START + 2 * HOUR);
    finishExpiredPhase();
    expect(toast.error).not.toHaveBeenCalled();
    expect(localStorageService.getFocusStreak().count).toBe(1);
  });
});
