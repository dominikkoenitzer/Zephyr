import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const { finishExpiredPhase, finishPhase } = await import('./focusTimer');
const { localStorageService } = await import('./localStorage');
const { notificationService } = await import('./notificationService');

const preset = { workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
const start = new Date(2026, 8, 30, 10, 0).getTime();
const breakEnd = start + 300_000;

// What the Focus page's own tick calls when its countdown of the break reaches zero.
const focusPageFinishesBreak = () =>
  finishPhase({
    isBreak: true,
    completed: 1,
    preset,
    selectedPreset: 'pomodoro',
    sessionTask: null,
    autoStartBreaks: false,
    autoStartFocus: false,
    endedAt: breakEnd,
  });

describe('a break that runs out with two tabs open', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(start);
  });

  afterEach(() => vi.useRealTimers());

  const saveRunningBreak = () =>
    localStorageService.saveTimerState({
      timeLeft: 300,
      isRunning: true,
      isBreak: true,
      pomodorosCompleted: 1,
      workTime: 1500,
      breakTime: 300,
      longBreakTime: 900,
      sessionTotal: 300,
    });

  it('chimes and notifies once when another tab finished it first', () => {
    saveRunningBreak();
    vi.setSystemTime(breakEnd + 400);
    expect(finishExpiredPhase()).toBe(true);
    focusPageFinishesBreak();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledTimes(1);
  });

  it('still chimes when the Focus page is the only tab', () => {
    saveRunningBreak();
    vi.setSystemTime(breakEnd + 400);
    focusPageFinishesBreak();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledWith('timer', 'Break over', expect.any(String));
  });

  it('still chimes when no timer is stored', () => {
    vi.setSystemTime(breakEnd + 400);
    focusPageFinishesBreak();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
  });
});
