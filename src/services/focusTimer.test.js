import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const { finishExpiredPhase, finishPhase } = await import('./focusTimer');
const { localStorageService } = await import('./localStorage');
const { notificationService } = await import('./notificationService');
const { toast } = await import('sonner');

const preset = { workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
const run = (endedAt) =>
  finishPhase({
    isBreak: false,
    completed: 0,
    preset,
    selectedPreset: 'pomodoro',
    sessionTask: null,
    autoStartBreaks: false,
    autoStartFocus: false,
    endedAt,
  });

describe('finishPhase', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('logs a finished session at the time it ended', () => {
    const endedAt = new Date(2026, 8, 30, 9, 25).getTime();
    run(endedAt);
    const sessions = localStorageService.getFocusSessions();
    expect(sessions).toHaveLength(1);
    expect(new Date(sessions[0].date).getTime()).toBe(endedAt);
  });

  it('logs a session once when two tabs finish it a moment apart', () => {
    const endedAt = Date.now() - 1000;
    run(endedAt);
    run(endedAt + 800);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
    expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
  });

  it('still logs two real sessions that end minutes apart', () => {
    const endedAt = Date.now() - 600_000;
    run(endedAt);
    run(endedAt + 300_000);
    expect(localStorageService.getFocusSessions()).toHaveLength(2);
  });

  it('logs a session once when the stored list holds entries that are not sessions', () => {
    const earlier = { id: 's1', date: '2026-09-01T08:00:00.000Z', duration: 1500, type: 'work' };
    localStorage.setItem('zephyr_focus_sessions', JSON.stringify([null, earlier, 5, 'work']));
    const endedAt = Date.now() - 1000;
    run(endedAt);
    run(endedAt + 800);
    const sessions = localStorageService.getFocusSessions();
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toEqual(earlier);
    expect(new Date(sessions[1].date).getTime()).toBe(endedAt);
    expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
  });
});

describe('the end of a phase, said in the app', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => vi.restoreAllMocks());

  it('does not call a session saved that the full storage did not take', () => {
    localStorageService.saveFocusStreak({ count: 2, lastDate: new Date(2020, 0, 1).toDateString() });
    const real = Storage.prototype.setItem;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (key === 'zephyr_focus_sessions') throw new DOMException('Full.', 'QuotaExceededError');
      return real.call(this, key, value);
    });

    const endedAt = Date.now();
    const next = run(endedAt);
    run(endedAt);
    expect(next.isBreak).toBe(true);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error.mock.calls[0][0]).toBe('Session not saved');
    expect(notificationService.createNotification.mock.calls.map((c) => c[1])).toEqual(['Session not saved']);
    expect(notificationService.showOsNotification.mock.calls.map((c) => c[1])).toEqual(['Session not saved']);
    expect(localStorageService.getFocusStreak().count).toBe(2);
    expect(localStorageService.getLastSession()).toBeNull();
  });

  it('says once in the app that a break is over', async () => {
    finishPhase({
      isBreak: true, completed: 1, preset, selectedPreset: 'pomodoro', sessionTask: null,
      autoStartBreaks: false, autoStartFocus: false, endedAt: Date.now(),
    });
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith('Break over', { description: 'The next session is ready when you are.' });
  });

  it('says once that a break is over when the full storage keeps the timer from moving on', async () => {
    localStorageService.saveTimerState({
      timeLeft: 0, isRunning: true, isBreak: true, pomodorosCompleted: 1, workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300,
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full.', 'QuotaExceededError');
    });
    try {
      // The shell checks the stored timer every second.
      [1, 2, 3].forEach(() => finishExpiredPhase());
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(notificationService.playChime).toHaveBeenCalledTimes(1);
      expect(toast.success).toHaveBeenCalledTimes(1);
      // Room is freed before the next check: the timer moves on without saying it again.
      Storage.prototype.setItem.mockRestore();
      finishExpiredPhase();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(localStorageService.getTimerState().isBreak).toBe(false);
      expect(notificationService.playChime).toHaveBeenCalledTimes(1);
      expect(toast.success).toHaveBeenCalledTimes(1);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('does not say it again when Focus ended the break and the shell finds the stored one', async () => {
    const start = Date.now() + 3_600_000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    localStorageService.saveTimerState({
      timeLeft: 60, isRunning: true, isBreak: true, pomodorosCompleted: 1, workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300,
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full.', 'QuotaExceededError');
    });
    clock.mockReturnValue(start + 62_000);
    // Focus counts on its own and sees the end a moment before the stored one.
    finishPhase({
      isBreak: true, completed: 1, preset, selectedPreset: 'pomodoro', sessionTask: null,
      autoStartBreaks: false, autoStartFocus: false, endedAt: start + 59_700,
    });
    finishExpiredPhase();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });
});

describe('the focus streak', () => {
  const at = (day, hour) => new Date(2026, 8, day, hour).getTime();
  const streakFrom = (lastDate, endedAt) => {
    localStorage.clear();
    localStorageService.saveFocusStreak({ count: 4, lastDate: lastDate.toDateString() });
    run(endedAt);
    return localStorageService.getFocusStreak();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 30));
  });

  afterEach(() => vi.useRealTimers());

  it("reads a last day after today as today, so today's session keeps the count", () => {
    const today = new Date(2026, 8, 30).toDateString();
    expect(streakFrom(new Date(2026, 9, 1), at(30, 9))).toEqual({ count: 4, lastDate: today });
    expect(streakFrom(new Date(2027, 8, 30), at(30, 9))).toEqual({ count: 4, lastDate: today });
    expect(streakFrom(new Date(2026, 8, 30), at(30, 9))).toEqual({ count: 4, lastDate: today });
    expect(streakFrom(new Date(2026, 8, 29), at(30, 9))).toEqual({ count: 5, lastDate: today });
  });

  it('never moves the streak back for a session that ended before the stored day', () => {
    const ahead = new Date(2026, 9, 1);
    expect(streakFrom(ahead, at(29, 22))).toEqual({ count: 4, lastDate: ahead.toDateString() });
    const today = new Date(2026, 8, 30);
    expect(streakFrom(today, at(29, 22))).toEqual({ count: 4, lastDate: today.toDateString() });
  });
});

describe('finishExpiredPhase', () => {
  beforeEach(() => localStorage.clear());

  it('finishes a running phase whose time is up, and only once', () => {
    localStorageService.saveTimerState({ timeLeft: 0, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 1500 });
    expect(finishExpiredPhase(Date.now() + 1000)).toBe(true);
    expect(finishExpiredPhase(Date.now() + 2000)).toBe(false);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });

  it('leaves a phase that still has time alone', () => {
    localStorageService.saveTimerState({ timeLeft: 600, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 1500 });
    expect(finishExpiredPhase()).toBe(false);
  });
});

describe('finishPhase and finishExpiredPhase edges', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('starts the streak over after a day without a session', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 30));
    try {
      localStorageService.saveFocusStreak({ count: 4, lastDate: new Date(2026, 8, 28).toDateString() });
      run(new Date(2026, 8, 30, 9).getTime());
      expect(localStorageService.getFocusStreak().count).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives no second chime for a break another tab has already ended', () => {
    localStorageService.saveTimerState({ timeLeft: 1500, isRunning: false, isBreak: false, pomodorosCompleted: 1, workTime: 1500 });
    finishPhase({ isBreak: true, completed: 1, preset, selectedPreset: 'pomodoro', sessionTask: null, endedAt: Date.now() });
    expect(notificationService.playChime).not.toHaveBeenCalled();
  });

  it('gives the long break after the number of sessions the preset sets', () => {
    const next = finishPhase({
      isBreak: false, completed: 1, preset: { ...preset, sessionsUntilLongBreak: 2 }, selectedPreset: 'pomodoro',
      sessionTask: null, endedAt: Date.now() - 1000,
    });
    expect(next).toMatchObject({ isBreak: true, timeLeft: 900, longBreak: true });
  });

  it('says 0 sessions today for a session that ended on an earlier day', () => {
    run(Date.now() - 2 * 86_400_000);
    expect(notificationService.createNotification.mock.calls[0][2]).toMatch(/^0 sessions today\./);
  });

  it('logs an expired session at the length it was started with', () => {
    localStorageService.saveTimerState({ timeLeft: 0, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 600 });
    finishExpiredPhase(Date.now() + 1000);
    expect(localStorageService.getFocusSessions()[0].duration).toBe(600);
  });

  it('reads a stored preset colour from an old version as its preset token', async () => {
    const { readPresets } = await import('./focusTimer');
    localStorage.setItem('focusTimerPresets', JSON.stringify([{ id: 'custom-1', name: 'Mine', color: 'hsl(var(--primary))' }]));
    expect(readPresets().find((p) => p.id === 'custom-1').color).toBe('hsl(var(--preset-blue))');
  });
});

describe('finishing a session, what else it records', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('marks the focus timer as used for the first-visit dashboard', () => {
    run(Date.now() - 1000);
    expect(localStorageService.getOnboarding().focusStarted).toBe(true);
  });

  it('finishes the session task from the toast', async () => {
    const { toast } = await import('sonner');
    const task = localStorageService.addTask({ title: 'Write' });
    finishPhase({ isBreak: false, completed: 0, preset, selectedPreset: 'pomodoro', sessionTask: task, endedAt: Date.now() - 1000 });
    toast.success.mock.calls[0][1].action.onClick();
    expect(localStorageService.getTasks()[0].completed).toBe(true);
  });

  it('leaves a running timer saved without a time alone', () => {
    localStorage.setItem('zephyr_timer_state', JSON.stringify({ timeLeft: 0, isRunning: true, isBreak: false, workTime: 1500 }));
    expect(finishExpiredPhase(Date.now())).toBe(false);
  });

  it('counts toward the long break of the selected preset', () => {
    localStorage.setItem('selectedFocusPreset', 'long');
    localStorageService.saveTimerState({ timeLeft: 0, isRunning: true, isBreak: false, pomodorosCompleted: 2 });
    finishExpiredPhase(Date.now() + 1000);
    expect(localStorageService.getTimerState()).toMatchObject({ isBreak: true, longBreak: true, timeLeft: 20 * 60 });
  });
});

describe('a preset edited during a session whose break then ran out unseen', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('readies the next focus at the preset length as it is now, and logs the session at its own', () => {
    localStorageService.saveSettings({ autoStartBreaks: true, autoStartFocus: false });
    localStorageService.saveTimerState({
      timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: 0,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500,
    });
    localStorage.setItem('focusTimerPresets', JSON.stringify([{ id: 'pomodoro', workTime: 3000 }]));
    vi.setSystemTime(new Date(2026, 8, 30, 10, 25)); // the session ended at 9:25, its break at 9:30
    expect(finishExpiredPhase()).toBe(true);
    expect(localStorageService.getFocusSessions()[0].duration).toBe(1500);
    expect(localStorageService.getTimerState()).toMatchObject({ isBreak: false, isRunning: false, timeLeft: 3000, sessionTotal: 3000 });
  });
});

describe('an expired phase finished from the saved timer alone', () => {
  const saved = { workTime: 1500, breakTime: 300, longBreakTime: 900 };
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ['short', 1, 0, 300],
    ['long', 4, 3, 900],
  ])('gives the %s break after round %s the length saved with the running timer, not the edited preset', (_kind, _round, done, length) => {
    localStorageService.saveSettings({ autoStartBreaks: false, autoStartFocus: false });
    localStorageService.saveTimerState({ timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: done, ...saved, sessionTotal: 1500 });
    localStorage.setItem('focusTimerPresets', JSON.stringify([{ id: 'pomodoro', shortBreak: 600, longBreak: 1800 }]));
    vi.setSystemTime(new Date(2026, 8, 30, 9, 26));
    expect(finishExpiredPhase()).toBe(true);
    expect(localStorageService.getTimerState()).toMatchObject({ isBreak: true, timeLeft: length, sessionTotal: length });
  });

  it.each([
    ['automatic focus', true, { autoStartBreaks: false, autoStartFocus: true }],
    ['automatic breaks', false, { autoStartBreaks: true, autoStartFocus: false }],
  ])('after an expired break with only %s on, the next focus is running: %s', (_label, running, settings) => {
    localStorageService.saveSettings(settings);
    localStorageService.saveTimerState({ timeLeft: 300, isRunning: true, isBreak: true, pomodorosCompleted: 1, ...saved, sessionTotal: 300 });
    vi.setSystemTime(new Date(2026, 8, 30, 9, 5, 10));
    expect(finishExpiredPhase()).toBe(true);
    expect(localStorageService.getTimerState()).toMatchObject({ isBreak: false, isRunning: running });
  });
});
