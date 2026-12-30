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

describe('usePomodoro', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the length a running session started with when its preset is edited', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(300);

    act(() => {
      timer.setEditingPreset({ ...timer.currentPreset, workTime: 50 * 60 });
      timer.setNewPresetName(timer.currentPreset.name);
    });
    act(() => timer.handleSavePreset());

    expect(timer.timeLeft).toBe(1200);
    expect(timer.currentSessionTime).toBe(1500);
    expect(timer.progress).toBe(20);
    expect(localStorageService.getTimerState().workTime).toBe(1500);

    seconds(1200);
    const sessions = localStorageService.getFocusSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].duration).toBe(1500);

    // The edit applies from the next focus session.
    act(() => timer.skipSession());
    expect(timer.timeLeft).toBe(3000);
    expect(timer.currentSessionTime).toBe(3000);
  });

  it('holds a pause another Focus tab made, and logs nothing for it', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    // The other tab pauses the same session and saves it; this tab hears it as a storage event.
    const paused = JSON.stringify({
      timeLeft: 1440, isRunning: false, isBreak: false, pomodorosCompleted: 0,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500, lastSaved: Date.now(),
    });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'zephyr_timer_state', newValue: paused })));
    seconds(1500);
    expect(timer.isRunning).toBe(false);
    expect(timer.timeLeft).toBe(1440);
    expect(localStorageService.getFocusSessions()).toHaveLength(0);
  });

  it('holds a pause from a tab of the oldest version, which saves no phase length', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    const paused = JSON.stringify({
      timeLeft: 1440, isRunning: false, isBreak: false, pomodorosCompleted: 0,
      workTime: 1500, breakTime: 300, longBreakTime: 900, lastSaved: Date.now(),
    });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'zephyr_timer_state', newValue: paused })));
    seconds(1500);
    expect(timer.isRunning).toBe(false);
    expect(timer.timeLeft).toBe(1440);
    expect(localStorageService.getFocusSessions()).toHaveLength(0);
  });

  it('runs on when a tab of the oldest version that never started saves its full length close to this clock', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(3);
    const idle = JSON.stringify({
      timeLeft: 1500, isRunning: false, isBreak: false, pomodorosCompleted: 0,
      workTime: 1500, breakTime: 300, longBreakTime: 900, lastSaved: Date.now(),
    });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'zephyr_timer_state', newValue: idle })));
    seconds(5);
    expect(timer.isRunning).toBe(true);
    expect(timer.timeLeft).toBe(1492);
  });

  it.each([
    ['picks another preset', { timeLeft: 2700, workTime: 2700, sessionTotal: 2700 }],
    ['takes another task', { timeLeft: 1500, workTime: 1500, sessionTotal: 1500 }],
    ['picks another preset in the oldest version', { timeLeft: 2700, workTime: 2700 }],
    ['takes another task in the oldest version', { timeLeft: 1500, workTime: 1500 }],
  ])('runs on when a Focus tab that never started %s', (_, saved) => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    const idle = JSON.stringify({
      ...saved, isRunning: false, isBreak: false, pomodorosCompleted: 0,
      breakTime: 300, longBreakTime: 900, lastSaved: Date.now(),
    });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'zephyr_timer_state', newValue: idle })));
    seconds(5);
    expect(timer.isRunning).toBe(true);
    expect(timer.timeLeft).toBe(1435);
  });

  it('opens on the default preset when the browser blocks site data', () => {
    timer = undefined;
    const blocked = () => { throw new DOMException('Access is denied for this document.', 'SecurityError'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mount();
      expect(timer?.currentPreset.id).toBe('pomodoro');
    } finally {
      vi.restoreAllMocks();
      quiet.mockRestore();
    }
  });

  it('does not skip a focus session that has not started', () => {
    mount();
    const length = timer.currentSessionTime;
    act(() => timer.skipSession());

    expect(timer.isBreak).toBe(false);
    expect(timer.timeLeft).toBe(length);
    expect(timer.currentSessionTime).toBe(length);
  });

  it('gives a short break for a session skipped right after the long break', () => {
    localStorageService.saveTimerState({
      timeLeft: 1500, isRunning: false, isBreak: false, pomodorosCompleted: 4,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500, focusTask: null,
    });
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    act(() => timer.skipSession());

    expect(timer.isBreak).toBe(true);
    expect(timer.sessionType.text).toBe('Short break');
    expect(timer.timeLeft).toBe(300);
    expect(timer.currentSessionTime).toBe(300);
    expect(timer.progress).toBe(0);
    expect(localStorageService.getTimerState().sessionTotal).toBe(300);
  });

  it('still gives the long break after the session that earns it', () => {
    localStorageService.saveTimerState({
      timeLeft: 1500, isRunning: false, isBreak: false, pomodorosCompleted: 3,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500, focusTask: null,
    });
    mount();
    act(() => timer.toggleTimer());
    seconds(1500);

    expect(timer.isBreak).toBe(true);
    expect(timer.sessionType.text).toBe('Long break');
    expect(timer.timeLeft).toBe(900);
    expect(timer.currentSessionTime).toBe(900);
  });

  it('keeps the end time when the session task changes while it runs', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(1);
    act(() => vi.advanceTimersByTime(900));
    act(() => timer.setSessionTask({ id: null, title: 'Write the report' }));
    act(() => vi.advanceTimersByTime(1500 * 1000 - 1900));

    expect(timer.isBreak).toBe(true);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });

  it('leaves the timer keys to the notification panel while it is open', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    const key = (k) =>
      act(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k === ' ' ? 'Space' : `Key${k.toUpperCase()}`, bubbles: true, cancelable: true })));

    const panel = document.createElement('div');
    panel.setAttribute('data-notification-panel', '');
    document.body.appendChild(panel);
    for (const k of ['r', 's', 'f', ' ']) key(k);
    expect(timer.isRunning).toBe(true);
    expect(timer.timeLeft).toBe(1440);
    expect(timer.isBreak).toBe(false);
    expect(timer.isFullScreen).toBe(false);

    panel.remove();
    key('r');
    expect(timer.isRunning).toBe(false);
    expect(timer.timeLeft).toBe(1500);
  });

  it('asks for notification permission when a session is started, not on arrival', () => {
    const requestPermission = vi.fn(() => Promise.resolve('default'));
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'default', requestPermission }));
    mount();
    seconds(5);
    expect(requestPermission).not.toHaveBeenCalled();

    act(() => timer.toggleTimer());
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it('asks for notification permission when a task starts a session', () => {
    const requestPermission = vi.fn(() => Promise.resolve('default'));
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'default', requestPermission }));
    mount({ pathname: '/focus', search: '?start=1', state: { task: { id: 'a', title: 'Write the report' } } });

    expect(timer.isRunning).toBe(true);
    expect(timer.sessionTask).toEqual({ id: 'a', title: 'Write the report' });
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it('takes the task by its id when the link was opened in a new tab', () => {
    localStorageService.addTask({ id: 'a', title: 'Write the report' });
    mount('/focus?start=1&task=a');

    expect(timer.isRunning).toBe(true);
    expect(timer.sessionTask).toEqual({ id: 'a', title: 'Write the report' });
  });

  it('starts without a task when the id in the link is gone', () => {
    mount('/focus?start=1&task=gone');

    expect(timer.isRunning).toBe(true);
    expect(timer.sessionTask).toBeNull();
  });

  it('does not ask for notification permission when notifications are switched off', () => {
    const requestPermission = vi.fn(() => Promise.resolve('default'));
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'default', requestPermission }));
    localStorage.setItem('zephyr_notification_settings', JSON.stringify({ enabled: false }));
    mount();
    act(() => timer.toggleTimer());
    act(() => timer.toggleTimer());

    localStorage.setItem('zephyr_notification_settings', JSON.stringify({ enabled: true, timer: { enabled: false } }));
    act(() => timer.toggleTimer());

    expect(timer.isRunning).toBe(true);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  const focused = (role) => {
    const button = document.createElement('button');
    if (role) button.setAttribute('role', role);
    container.appendChild(button);
    button.focus();
    return button;
  };

  const press = (target, key) =>
    act(() => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });

  it.each(['r', 's', 'f', 'R', 'S', 'F'])('leaves %s to a focused select, which jumps to the option typed', (key) => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);

    press(focused('combobox'), key);

    expect(timer.isRunning).toBe(true);
    expect(timer.isBreak).toBe(false);
    expect(timer.timeLeft).toBe(1440);
    expect(timer.isFullScreen).toBe(false);
  });

  it('still takes R, S and F on a plain focused button', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    const button = focused();

    press(button, 'f');
    expect(timer.isFullScreen).toBe(true);
    press(button, 's');
    expect(timer.isBreak).toBe(true);
    press(button, 'r');
    expect(timer.isRunning).toBe(false);
    expect(timer.timeLeft).toBe(timer.currentSessionTime);
  });

  it('finishes a break that ran out while closed before start=1 starts a focus session', () => {
    localStorageService.saveTimerState({
      timeLeft: 60, isRunning: true, isBreak: true, longBreak: false, pomodorosCompleted: 1,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300, focusTask: null,
    });
    vi.setSystemTime(new Date(2026, 8, 30, 9, 10));
    mount('/focus?start=1');

    expect(localStorageService.getFocusSessions()).toHaveLength(0);
    expect(localStorageService.getFocusStreak().count).toBe(0);
    expect(timer.isBreak).toBe(false);
    expect(timer.isRunning).toBe(true);
    expect(timer.timeLeft).toBe(1500);
    seconds(10);
    expect(timer.timeLeft).toBe(1490);
    expect(localStorageService.getFocusSessions()).toHaveLength(0);
  });

  it('logs a focus session that ran out while closed once when opened with start=1', () => {
    localStorageService.saveTimerState({
      timeLeft: 60, isRunning: true, isBreak: false, pomodorosCompleted: 0,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500, focusTask: null,
    });
    vi.setSystemTime(new Date(2026, 8, 30, 9, 10));
    mount('/focus?start=1');

    expect(localStorageService.getFocusSessions()).toHaveLength(1);
    expect(timer.sessionsCompleted).toBe(1);
    seconds(120);
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
  });

  it('takes nothing off a running session saved after now, as a clock set back leaves it', () => {
    localStorage.setItem('zephyr_timer_state', JSON.stringify({
      timeLeft: 300, isRunning: true, isBreak: false, pomodorosCompleted: 0,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500, lastSaved: Date.now() + 3_600_000,
    }));
    mount();

    expect(timer.timeLeft).toBe(300);
    expect(timer.isRunning).toBe(true);
  });
});
