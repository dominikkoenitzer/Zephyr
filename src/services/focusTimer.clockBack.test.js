// Two sessions whose ends read the same on the clock, as the device clock was put back in between.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const { finishExpiredPhase, finishPhase } = await import('./focusTimer');
const { localStorageService } = await import('./localStorage');
const { nextStamp } = await import('../lib/timer');

const START = new Date(2026, 9, 14, 9, 0).getTime();
const END = START + 1500 * 1000;
const preset = { workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };

const start = (completed, actedAt) => {
  localStorageService.saveTimerState({
    timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: completed, workTime: 1500, breakTime: 300,
    longBreakTime: 900, sessionTotal: 1500, actedAt,
  });
  return actedAt;
};
const logged = () => localStorageService.getFocusSessions().length;

describe('a clock put back by one focus and its break', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(START);
  });
  afterEach(() => vi.useRealTimers());

  it.each([-20_000, 0, 20_000])('logs the second session when its end reads %i ms from the first', (apart) => {
    start(0, START);
    vi.setSystemTime(END);
    finishExpiredPhase();
    vi.setSystemTime(START + apart);
    start(1, nextStamp(Date.now(), localStorageService.getTimerState().actedAt));
    vi.setSystemTime(END + apart);
    finishExpiredPhase();
    expect(logged()).toBe(2);
    expect(localStorageService.getTimerState()).toMatchObject({ isBreak: true, pomodorosCompleted: 2 });
  });

  it('logs the second session when the Focus page finishes it', () => {
    const finish = (completed, actedAt, endedAt) =>
      finishPhase({ isBreak: false, completed, preset, selectedPreset: 'pomodoro', sessionTask: null, endedAt, actedAt });
    const first = finish(0, start(0, START), END);
    finish(1, start(1, nextStamp(START, first.actedAt)), END + 20_000);
    expect(logged()).toBe(2);
  });

  it('still logs one session once when the clock was put back while it ran and two tabs finish it', () => {
    const phase = { isBreak: false, completed: 0, preset, selectedPreset: 'pomodoro', sessionTask: null, actedAt: start(0, END + 600_000) };
    finishPhase({ ...phase, endedAt: END });
    finishPhase({ ...phase, endedAt: END + 800 });
    expect(logged()).toBe(1);
  });
});
