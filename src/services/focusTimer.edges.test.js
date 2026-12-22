// The focus timer across midnight and across a clock change. Run with TZ set per zone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHANGE_INSTANTS, EDGE_DAYS, ZONE, addKey, at, keyOf } from '../lib/edgeDays';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const { finishExpiredPhase } = await import('./focusTimer');
const { localStorageService } = await import('./localStorage');
const { focusToday } = await import('../lib/dashboard');
const { timerSnapshot } = await import('../lib/timer');

const running = (lastSaved, timeLeft = 1500) => ({
  isRunning: true, isBreak: false, timeLeft, lastSaved, pomodorosCompleted: 0, workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500,
});
const store = (state) => localStorage.setItem('zephyr_timer_state', JSON.stringify(state));

describe(`the focus timer in ${ZONE}`, () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it.each(EDGE_DAYS)('a session started at 23:50 on %s is logged on the next day, where it ended', (day) => {
    const next = addKey(day, 1);
    const started = at(day, 23, 50, 0).getTime();
    const ended = started + 1500 * 1000;
    localStorageService.saveFocusStreak({ count: 2, lastDate: at(day).toDateString() });
    store(running(started));

    vi.setSystemTime(at(day, 23, 59, 59));
    expect(timerSnapshot(localStorageService.getTimerState(), Date.now())).toMatchObject({ running: true, timeLeft: 901 });
    expect(finishExpiredPhase()).toBe(false);

    vi.setSystemTime(at(next, 0, 20, 0));
    expect(finishExpiredPhase()).toBe(true);
    const sessions = localStorageService.getFocusSessions();
    expect(sessions.map((s) => [new Date(s.date).getTime(), s.duration])).toEqual([[ended, 1500]]);
    expect(keyOf(new Date(sessions[0].date))).toBe(next);
    expect(focusToday(sessions, at(next, 12))).toEqual({ sessions: 1, minutes: 25 });
    expect(focusToday(sessions, at(day, 12))).toEqual({ sessions: 0, minutes: 0 });
    expect(localStorageService.getFocusStreak()).toEqual({ count: 3, lastDate: at(next).toDateString() });
  });

  it.each(EDGE_DAYS)('a session that ran out on %s and is found days later still counts for that day', (day) => {
    const ended = at(day, 23, 59, 59).getTime();
    store(running(ended - 1500 * 1000));
    vi.setSystemTime(at(addKey(day, 3), 9, 0, 0));

    expect(finishExpiredPhase()).toBe(true);
    const sessions = localStorageService.getFocusSessions();
    expect(keyOf(new Date(sessions[0].date))).toBe(day);
    expect(localStorageService.getFocusStreak()).toEqual({ count: 1, lastDate: at(day).toDateString() });
  });

  it.each(EDGE_DAYS)('sessions on the day before %s, on it and after it make a streak of three', (day) => {
    for (const [n, count] of [[-1, 1], [0, 2], [1, 3]]) {
      const ended = at(addKey(day, n), 12, 0, 0).getTime();
      store(running(ended - 1500 * 1000));
      vi.setSystemTime(ended + 1000);
      expect(finishExpiredPhase()).toBe(true);
      expect(localStorageService.getFocusStreak()).toEqual({ count, lastDate: at(addKey(day, n)).toDateString() });
    }
  });

  it.each(CHANGE_INSTANTS)('a session running across the clock change at %i runs its full 25 minutes', (change) => {
    const started = change - 10 * 60_000;
    const ended = started + 1500 * 1000;
    store(running(started));

    vi.setSystemTime(change - 1000);
    expect(timerSnapshot(localStorageService.getTimerState(), Date.now()).timeLeft).toBe(901);
    vi.setSystemTime(change + 5 * 60_000);
    expect(timerSnapshot(localStorageService.getTimerState(), Date.now())).toMatchObject({ running: true, timeLeft: 600 });
    expect(finishExpiredPhase()).toBe(false);

    vi.setSystemTime(ended);
    expect(finishExpiredPhase()).toBe(true);
    const sessions = localStorageService.getFocusSessions();
    expect(sessions.map((s) => [new Date(s.date).getTime(), s.duration])).toEqual([[ended, 1500]]);
    expect(focusToday(sessions, new Date(ended))).toEqual({ sessions: 1, minutes: 25 });
  });
});
