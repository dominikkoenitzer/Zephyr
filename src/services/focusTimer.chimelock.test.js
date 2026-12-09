import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const { BREAK_END_CHANNEL, finishExpiredPhase, finishPhase } = await import('./focusTimer');
const { localStorageService } = await import('./localStorage');
const { notificationService } = await import('./notificationService');

const preset = { workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
const start = new Date(2026, 8, 30, 10, 0).getTime();
const breakEnd = start + 300_000;
const breakState = (timeLeft, pomodorosCompleted = 1) => ({
  timeLeft, isRunning: true, isBreak: true, pomodorosCompleted,
  workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300,
});
const focusPageFinishesBreak = (completed = 1, endedAt = breakEnd) =>
  finishPhase({
    isBreak: true, completed, preset, selectedPreset: 'pomodoro', sessionTask: null,
    autoStartBreaks: false, autoStartFocus: false, endedAt,
  });

// Web Locks as the browser gives them, shared by every tab of one test: a lock is held from the request until its callback settles.
const makeLocks = () => {
  const held = new Set();
  const pending = [];
  return {
    request(name, options, callback) {
      const granted = !held.has(name);
      if (granted) held.add(name);
      const run = Promise.resolve()
        .then(() => callback(granted ? { name, mode: 'exclusive' } : null))
        .finally(() => { if (granted) held.delete(name); });
      pending.push(run);
      return run;
    },
    settled: () => Promise.all(pending),
  };
};

let locks;

describe('two tabs finish one break', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(start);
    locks = makeLocks();
    Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
  });
  afterEach(() => {
    delete navigator.locks;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('chimes once when both tabs read the break before either saves', async () => {
    localStorageService.saveTimerState(breakState(300));
    vi.setSystemTime(breakEnd + 400);
    const read = localStorageService.getTimerState.bind(localStorageService);
    let calls = 0;
    // Shell tab: finishExpiredPhase reads (call 1), then finishPhase reads `before` (call 2).
    // The Focus tab runs whole between the shell tab's read and its save.
    vi.spyOn(localStorageService, 'getTimerState').mockImplementation(() => {
      const seen = read();
      calls += 1;
      if (calls === 2) focusPageFinishesBreak();
      return seen;
    });
    expect(finishExpiredPhase()).toBe(true);
    await locks.settled();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledTimes(1);
  });

  it('chimes once when both tabs read the chime marker before either writes it', async () => {
    localStorageService.saveTimerState(breakState(300));
    vi.setSystemTime(breakEnd + 400);
    const read = localStorageService.getTimerState.bind(localStorageService);
    let calls = 0;
    vi.spyOn(localStorageService, 'getTimerState').mockImplementation(() => {
      const seen = read();
      calls += 1;
      if (calls === 2) focusPageFinishesBreak();
      return seen;
    });
    // Each tab's storage sits in its own process: the first two looks at the marker see it as it was before either tab wrote it.
    const getItem = Storage.prototype.getItem;
    let markerReads = 0;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
      if (key === 'focusTimerBreakChimed' && markerReads++ < 2) return null;
      return getItem.call(this, key);
    });
    expect(finishExpiredPhase()).toBe(true);
    await locks.settled();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledTimes(1);
  });

  it('chimes once when the later Focus tab saves its last second after the other tab finished', async () => {
    localStorageService.saveTimerState(breakState(1));
    vi.setSystemTime(breakEnd);
    focusPageFinishesBreak(); // tab A ends the break at its end time
    await locks.settled();
    vi.setSystemTime(breakEnd + 300);
    localStorageService.saveTimerState(breakState(1)); // tab B, whose end is later, saves its 0:01
    vi.setSystemTime(breakEnd + 1300);
    focusPageFinishesBreak(); // tab B ends the same break
    await locks.settled();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledTimes(1);
  });

  it('chimes once for the next break after a chimed one', async () => {
    localStorageService.saveTimerState(breakState(1));
    vi.setSystemTime(breakEnd);
    focusPageFinishesBreak();
    await locks.settled();

    const nextEnd = breakEnd + 1800_000;
    vi.setSystemTime(nextEnd - 1000);
    localStorageService.saveTimerState(breakState(1, 2));
    vi.setSystemTime(nextEnd);
    focusPageFinishesBreak(2, nextEnd);
    vi.setSystemTime(nextEnd - 700);
    localStorageService.saveTimerState(breakState(1, 2));
    vi.setSystemTime(nextEnd + 900);
    focusPageFinishesBreak(2, nextEnd + 900);
    await locks.settled();
    expect(notificationService.playChime).toHaveBeenCalledTimes(2);
  });

  it('chimes for a break reached by skipping focus, which keeps the count', async () => {
    localStorageService.saveTimerState(breakState(1));
    vi.setSystemTime(breakEnd);
    focusPageFinishesBreak();
    await locks.settled();

    const nextEnd = breakEnd + 400_000;
    vi.setSystemTime(nextEnd - 1000);
    localStorageService.saveTimerState(breakState(1));
    vi.setSystemTime(nextEnd);
    focusPageFinishesBreak(1, nextEnd);
    await locks.settled();
    expect(notificationService.playChime).toHaveBeenCalledTimes(2);
  });

  it('chimes and notifies when one tab finishes the break alone', async () => {
    localStorageService.saveTimerState(breakState(300));
    vi.setSystemTime(breakEnd + 400);
    expect(finishExpiredPhase()).toBe(true);
    await locks.settled();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledWith('timer', 'Break over', expect.any(String));
  });

  it('returns the next phase and saves it at once', () => {
    localStorageService.saveTimerState(breakState(1));
    vi.setSystemTime(breakEnd);
    const next = focusPageFinishesBreak();
    expect(next).toMatchObject({ isBreak: false, isRunning: false, sessionsCompleted: 1, timeLeft: 1500 });
    expect(localStorageService.getTimerState()).toMatchObject({ isBreak: false, timeLeft: 1500 });
  });
});

describe('two tabs finish one break without Web Locks', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
  });
  afterEach(() => vi.useRealTimers());

  it('skips the break end another tab announced', async () => {
    const otherTab = new BroadcastChannel(BREAK_END_CHANNEL);
    localStorageService.saveTimerState(breakState(1));
    vi.setSystemTime(breakEnd);
    otherTab.postMessage('1');
    await new Promise((resolve) => setTimeout(resolve, 20));
    focusPageFinishesBreak();
    otherTab.close();
    expect(notificationService.playChime).not.toHaveBeenCalled();
    expect(notificationService.showOsNotification).not.toHaveBeenCalled();
  });

  it('announces the break end it chimes and keeps to the stored marker', async () => {
    const otherTab = new BroadcastChannel(BREAK_END_CHANNEL);
    const heard = [];
    otherTab.onmessage = (event) => heard.push(event.data);
    localStorageService.saveTimerState(breakState(1, 2));
    vi.setSystemTime(breakEnd);
    focusPageFinishesBreak(2);
    vi.setSystemTime(breakEnd + 300);
    localStorageService.saveTimerState(breakState(1, 2));
    vi.setSystemTime(breakEnd + 1300);
    focusPageFinishesBreak(2);
    await new Promise((resolve) => setTimeout(resolve, 20));
    otherTab.close();
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(heard).toEqual(['2']);
  });

  it('chimes as before when the browser has neither', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    vi.resetModules();
    const fresh = await import('./focusTimer');
    vi.unstubAllGlobals();
    localStorageService.saveTimerState(breakState(1, 3));
    vi.setSystemTime(breakEnd);
    fresh.finishPhase({
      isBreak: true, completed: 3, preset, selectedPreset: 'pomodoro', sessionTask: null,
      autoStartBreaks: false, autoStartFocus: false, endedAt: breakEnd,
    });
    expect(notificationService.playChime).toHaveBeenCalledTimes(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledTimes(1);
  });
});
