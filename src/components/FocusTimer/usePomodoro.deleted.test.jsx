import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../../services/notificationService', async (importOriginal) => {
  const real = await importOriginal();
  const service = real.notificationService;
  return { ...real, notificationService: { allows: service.allows.bind(service), createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() } };
});

const { usePomodoro } = await import('./usePomodoro');
const { wipeAllData } = await import('../../lib/backup');
const { localStorageService } = await import('../../services/localStorage');
const { notificationService } = await import('../../services/notificationService');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Focus pages over one storage; what one writes or removes reaches the others once `deliver` runs, as a browser tells other tabs.
let open = [];
let events = [];

const deliver = () => {
  while (events.length) {
    const event = events.shift();
    act(() => window.dispatchEvent(new StorageEvent('storage', event)));
  }
};

const openTab = (entry = '/focus') => {
  const tab = { timer: null };
  const Harness = () => {
    tab.timer = usePomodoro();
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => {
    root.render(<MemoryRouter initialEntries={[entry]}><Harness /></MemoryRouter>);
  });
  tab.close = () => {
    act(() => root.unmount());
    open = open.filter((other) => other !== tab);
  };
  open.push(tab);
  deliver();
  return tab;
};

const letter = { id: 'task-letter', title: 'Write letter' };
const openOnLetter = () => openTab({ pathname: '/focus', search: '?start=1', state: { task: letter } });
const press = (change) => {
  act(change);
  deliver();
};
const seconds = (n) => {
  act(() => vi.advanceTimersByTime(n * 1000));
  deliver();
};
// Settings, Delete all data, in another tab: every Zephyr key goes, and this tab hears of each removal.
const deleteElsewhere = () => {
  wipeAllData();
  deliver();
};
const logged = () => localStorageService.getFocusSessions().map((s) => [s.duration, s.task?.title ?? null]);
const stored = () => localStorageService.getTimerState();
const atFirstVisit = (tab) => [tab.timer.isRunning, tab.timer.isBreak, tab.timer.timeLeft, tab.timer.sessionTask, tab.timer.sessionsCompleted];

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  open = [];
  events = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
  const write = Storage.prototype.setItem;
  const remove = Storage.prototype.removeItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
    const changed = this.getItem(key) !== String(value);
    write.call(this, key, value);
    if (changed) events.push({ key, newValue: String(value) });
  });
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function removeItem(key) {
    const there = this.getItem(key) !== null;
    remove.call(this, key);
    if (there) events.push({ key, newValue: null });
  });
  localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [{ ...letter, completed: false, createdAt: '2026-09-29T08:00:00.000Z' }], lastUpdated: 1 }));
  events = [];
});

afterEach(() => {
  [...open].forEach((tab) => tab.close());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('all data deleted in another tab', () => {
  it('a running session stops, and nothing from before is saved, logged or announced', () => {
    const a = openOnLetter();
    seconds(600);
    deleteElsewhere();
    expect(atFirstVisit(a)).toEqual([false, false, 1500, null, 0]);
    seconds(1600);
    expect(logged()).toEqual([]);
    expect(localStorage.getItem('zephyr_focus_streak')).toBeNull();
    expect(localStorage.getItem('zephyr_last_focus_session')).toBeNull();
    expect(notificationService.showOsNotification).not.toHaveBeenCalled();
    expect(stored()?.focusTask ?? null).toBeNull();
    expect(stored()?.isRunning ?? false).toBe(false);
  });

  it('a paused session forgets its task, and Start runs a session without it', () => {
    const a = openOnLetter();
    seconds(600);
    press(() => a.timer.toggleTimer());
    deleteElsewhere();
    expect(atFirstVisit(a)).toEqual([false, false, 1500, null, 0]);
    press(() => a.timer.toggleTimer());
    expect(stored().focusTask).toBeNull();
    seconds(1501);
    expect(logged()).toEqual([[1500, null]]);
  });

  it('a break waiting after a session gives way to a fresh focus session and count', () => {
    const a = openOnLetter();
    seconds(1501);
    expect([a.timer.isBreak, a.timer.sessionsCompleted]).toEqual([true, 1]);
    deleteElsewhere();
    expect(atFirstVisit(a)).toEqual([false, false, 1500, null, 0]);
    expect(logged()).toEqual([]);
  });

  it('a tab that saved the session again before it heard of the deletion still lets it go', () => {
    const a = openOnLetter();
    seconds(600);
    wipeAllData();
    const heard = events;
    events = [];
    // The tab ticks once more first, and writes its timer back.
    act(() => vi.advanceTimersByTime(1000));
    expect(stored().focusTask).toEqual(letter);
    events = [...heard, ...events];
    deliver();
    expect(atFirstVisit(a)).toEqual([false, false, 1500, null, 0]);
    expect(stored().focusTask).toBeNull();
    seconds(1600);
    expect(logged()).toEqual([]);
  });

  it('two tabs running the session both let it go, and a second deletion changes nothing', () => {
    const a = openOnLetter();
    const c = openTab();
    expect(c.timer.sessionTask).toEqual(letter);
    seconds(600);
    deleteElsewhere();
    deleteElsewhere();
    expect(atFirstVisit(a)).toEqual([false, false, 1500, null, 0]);
    expect(atFirstVisit(c)).toEqual([false, false, 1500, null, 0]);
    seconds(1600);
    expect(logged()).toEqual([]);
  });

  it('a session started after the deletion runs and is logged as usual', () => {
    const a = openOnLetter();
    seconds(600);
    deleteElsewhere();
    press(() => a.timer.toggleTimer());
    seconds(1501);
    expect(logged()).toEqual([[1500, null]]);
  });

  it('a timer never saved before, at first start, is not reset by other keys going', () => {
    localStorage.removeItem('zephyr_tasks');
    events = [];
    const a = openTab();
    press(() => a.timer.toggleTimer());
    press(() => localStorage.removeItem('zephyr_onboarding'));
    seconds(2);
    expect(a.timer.isRunning).toBe(true);
    seconds(1500);
    expect(logged()).toHaveLength(1);
  });
});

describe('a deletion heard late', () => {
  it('leaves alone a session another tab started after it', () => {
    const a = openOnLetter();
    seconds(600);
    wipeAllData();
    const late = events;
    events = [];
    // Tab a was asleep: meanwhile another tab started a fresh session, and only then does a hear of the deletion.
    const fresh = { timeLeft: 1500, isRunning: true, isBreak: false, pomodorosCompleted: 0, workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500, longBreak: false, focusTask: null, actedAt: Date.now() };
    localStorageService.saveTimerState(fresh);
    events = late;
    deliver();
    expect([a.timer.isRunning, a.timer.sessionTask, a.timer.timeLeft]).toEqual([true, null, 1500]);
    expect(stored()).toMatchObject({ isRunning: true, focusTask: null, actedAt: fresh.actedAt });
    seconds(1501);
    expect(logged()).toEqual([[1500, null]]);
  });
});
