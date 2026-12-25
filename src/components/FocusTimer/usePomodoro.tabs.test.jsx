import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../../services/notificationService', async (importOriginal) => {
  const { notificationService: real } = await importOriginal();
  return { notificationService: { allows: real.allows.bind(real), createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() } };
});

const { usePomodoro } = await import('./usePomodoro');
const { finishExpiredPhase } = await import('../../services/focusTimer');
const { localStorageService } = await import('../../services/localStorage');
const { notificationService } = await import('../../services/notificationService');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Two Focus pages over one storage. A browser tells the other tab of a write once the writer is done, so the events wait for `deliver`.
let open = [];
let events = [];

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

const deliver = () => {
  while (events.length) {
    const event = events.shift();
    act(() => window.dispatchEvent(new StorageEvent('storage', event)));
  }
};
/** One thing done in a tab, which the other tab hears of. */
const press = (change) => {
  act(change);
  deliver();
};
/** The same, unheard: the other tab was asleep. */
const pressUnheard = (change) => {
  act(change);
  events = [];
};
const wake = () => {
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  deliver();
};
const seconds = (n) => {
  act(() => vi.advanceTimersByTime(n * 1000));
  deliver();
};
const logged = () => localStorageService.getFocusSessions().map((s) => [s.duration, s.task?.title ?? null]);
const stored = () => localStorageService.getTimerState();
const storedPresets = () => JSON.parse(localStorage.getItem('focusTimerPresets') || '[]').map((p) => p.name);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  open = [];
  events = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
  const write = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
    const changed = this.getItem(key) !== String(value);
    write.call(this, key, value);
    if (changed) events.push({ key, newValue: String(value) });
  });
});

afterEach(() => {
  [...open].forEach((tab) => tab.close());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('one timer in two tabs', () => {
  it('a task picked in a tab at rest goes to the session another tab started and left', () => {
    const a = openTab();
    const b = openTab();
    press(() => b.timer.toggleTimer());
    seconds(1200);
    b.close();
    press(() => a.timer.setSessionTask({ id: 'x', title: 'Tax' }));
    seconds(301);
    expect(logged()).toEqual([[1500, 'Tax']]);
  });

  it('a session started by arriving from a task counts as started in every tab', () => {
    const a = openTab();
    const b = openTab({ pathname: '/focus', search: '?start=1', state: { task: { id: 'd', title: 'Dishes' } } });
    expect(a.timer.isRunning).toBe(true);
    expect(a.timer.sessionTask?.title).toBe('Dishes');
    seconds(1200);
    b.close();
    press(() => a.timer.setSessionTask({ id: 'x', title: 'Tax' }));
    seconds(301);
    expect(logged()).toEqual([[1500, 'Tax']]);
  });

  it('Start pressed in a tab that missed the start leaves the session running', () => {
    const a = openTab();
    const b = openTab();
    pressUnheard(() => b.timer.toggleTimer());
    press(() => a.timer.toggleTimer());
    expect([a.timer.isRunning, b.timer.isRunning]).toEqual([true, true]);
    seconds(1501);
    expect(logged()).toHaveLength(1);
  });

  it('a session paused and resumed in one tab runs on in the other and is logged once', () => {
    const a = openTab();
    press(() => a.timer.toggleTimer());
    seconds(600);
    const b = openTab();
    press(() => b.timer.toggleTimer());
    expect(a.timer.isRunning).toBe(false);
    seconds(60);
    press(() => b.timer.toggleTimer());
    expect(a.timer.isRunning).toBe(true);
    seconds(905);
    expect(logged()).toHaveLength(1);
  });

  it.each(['resetTimer', 'skipSession'])('%s in one tab ends the session in both, and nothing is logged', (act_) => {
    const a = openTab();
    press(() => a.timer.toggleTimer());
    seconds(300);
    const b = openTab();
    press(() => b.timer[act_]());
    expect([a.timer.isRunning, a.timer.isBreak]).toEqual([false, act_ === 'skipSession']);
    seconds(1500);
    expect(logged()).toEqual([]);
    expect(notificationService.showOsNotification).not.toHaveBeenCalled();
  });

  it('an end noticed late does not undo the break another tab started since', () => {
    const a = openTab();
    press(() => a.timer.toggleTimer());
    const end = Date.now() + 1500_000;
    // The tab hangs; the shell of another tab ends the session, and its break is started there.
    vi.setSystemTime(end + 200);
    act(() => finishExpiredPhase());
    localStorageService.saveTimerState({ ...stored(), isRunning: true, actedAt: end + 10_000, timeLeft: 300 });
    events = [];
    vi.setSystemTime(end + 60_000);
    seconds(1);
    expect([a.timer.isBreak, a.timer.isRunning]).toEqual([true, true]);
    expect(stored().isRunning).toBe(true);
    expect(logged()).toHaveLength(1);
  });

  it('a session that ends in both tabs is logged and told once', () => {
    const a = openTab();
    press(() => a.timer.toggleTimer());
    const b = openTab();
    seconds(1502);
    expect(logged()).toHaveLength(1);
    expect(notificationService.showOsNotification).toHaveBeenCalledTimes(1);
    expect([a.timer.isBreak, b.timer.isBreak]).toEqual([true, true]);
  });

  it('a tab that slept through a reset and a new start counts to the new end', () => {
    const a = openTab();
    press(() => a.timer.toggleTimer());
    seconds(300);
    localStorageService.saveTimerState({ ...stored(), timeLeft: 1500, isRunning: true, actedAt: Date.now() });
    events = [];
    wake();
    expect(a.timer.timeLeft).toBe(1500);
    seconds(1300);
    expect(logged()).toEqual([]);
    seconds(201);
    expect(logged()).toHaveLength(1);
  });

  it('Reset pressed where the timer looked at rest leaves the running session alone', () => {
    const a = openTab();
    const b = openTab();
    pressUnheard(() => b.timer.toggleTimer());
    press(() => a.timer.resetTimer());
    expect([a.timer.isRunning, b.timer.isRunning]).toEqual([true, true]);
  });

  it('an act after the clock was set back still counts as the newest', () => {
    const a = openTab();
    const b = openTab();
    press(() => a.timer.toggleTimer());
    vi.setSystemTime(Date.now() - 3_600_000);
    press(() => b.timer.toggleTimer());
    expect([a.timer.isRunning, b.timer.isRunning]).toEqual([false, false]);
  });

  it('the first save of a tab just opened does not undo a Start', () => {
    const a = openTab();
    const unacted = JSON.stringify(stored());
    act(() => a.timer.toggleTimer());
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'zephyr_timer_state', newValue: unacted })));
    expect(a.timer.isRunning).toBe(true);
  });

  it('runs on when everything stored is deleted elsewhere', () => {
    const a = openTab();
    press(() => a.timer.toggleTimer());
    localStorage.clear();
    seconds(2);
    expect(a.timer.isRunning).toBe(true);
  });
});

describe('presets in two tabs', () => {
  const thesis = { id: 'thesis', name: 'Thesis', color: '#123456', workTime: 3000, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
  const elsewhere = (list) => {
    localStorage.setItem('focusTimerPresets', JSON.stringify(list));
    events = [];
  };

  it.each([
    ['New, then Cancel', (t) => { press(() => t.timer.handleCreatePreset()); press(() => t.timer.cancelPresetEdit()); }, ['Thesis']],
    ['New, then Save', (t) => { press(() => t.timer.handleCreatePreset()); press(() => t.timer.handleSavePreset()); }, ['Thesis', 'New Timer']],
    ['an edit of a built-in one', (t) => {
      press(() => { t.timer.setEditingPreset(t.timer.presets[0]); t.timer.setNewPresetName('Mine'); });
      press(() => t.timer.handleSavePreset());
    }, ['Mine', 'Thesis']],
  ])('%s keeps a preset this tab has not heard of', (_, change, expected) => {
    const a = openTab();
    elsewhere([thesis]);
    change(a);
    expect(storedPresets()).toEqual(expected);
  });

  it('Delete takes out the one named and no other', () => {
    localStorage.setItem('focusTimerPresets', JSON.stringify([thesis]));
    const a = openTab();
    elsewhere([thesis, { ...thesis, id: 'reading', name: 'Reading' }]);
    press(() => a.timer.handleDeletePreset('thesis'));
    expect(storedPresets()).toEqual(['Reading']);
  });

  it('Save keeps a preset that was deleted elsewhere meanwhile', () => {
    localStorage.setItem('focusTimerPresets', JSON.stringify([thesis]));
    const a = openTab();
    press(() => { a.timer.setEditingPreset(thesis); a.timer.setNewPresetName('Thesis two'); });
    elsewhere([]);
    press(() => a.timer.handleSavePreset());
    expect(storedPresets()).toEqual(['Thesis two']);
  });

  it('shows a preset made elsewhere, and falls back when the chosen one goes', () => {
    const a = openTab();
    press(() => localStorage.setItem('focusTimerPresets', JSON.stringify([thesis])));
    expect(a.timer.presets.map((p) => p.name)).toContain('Thesis');
    press(() => a.timer.handlePresetChange('thesis'));
    expect(a.timer.timeLeft).toBe(3000);
    press(() => localStorage.setItem('focusTimerPresets', '[]'));
    expect([a.timer.currentPreset.id, a.timer.timeLeft]).toEqual(['pomodoro', 1500]);
  });
});

describe('another preset during a focus session', () => {
  const start = () => {
    const a = openTab();
    press(() => a.timer.toggleTimer());
    seconds(1440);
    press(() => a.timer.handlePresetChange('short'));
    return a;
  };

  it('asks first, and the session runs on and is logged at its end', () => {
    const a = start();
    expect([a.timer.askedPreset, a.timer.isRunning, a.timer.selectedPreset]).toEqual(['short', true, 'pomodoro']);
    seconds(61);
    expect(logged()).toHaveLength(1);
    expect([a.timer.askedPreset, a.timer.selectedPreset]).toEqual([null, 'pomodoro']);
  });

  it('keeps the session, or ends it, as answered', () => {
    const a = start();
    press(() => a.timer.keepSession());
    expect([a.timer.askedPreset, a.timer.isRunning, a.timer.timeLeft]).toEqual([null, true, 60]);
    press(() => a.timer.handlePresetChange('short'));
    press(() => a.timer.confirmPresetChange());
    expect([a.timer.askedPreset, a.timer.isRunning, a.timer.timeLeft, a.timer.selectedPreset]).toEqual([null, false, 900, 'short']);
    expect(logged()).toEqual([]);
  });

  it('asks for a paused session too, but not at rest or during a break', () => {
    const a = openTab();
    press(() => a.timer.handlePresetChange('short'));
    expect([a.timer.askedPreset, a.timer.timeLeft]).toEqual([null, 900]);
    press(() => a.timer.toggleTimer());
    seconds(60);
    press(() => a.timer.toggleTimer());
    press(() => a.timer.handlePresetChange('pomodoro'));
    expect([a.timer.askedPreset, a.timer.timeLeft]).toEqual(['pomodoro', 840]);
    press(() => a.timer.keepSession());
    press(() => a.timer.skipSession());
    press(() => a.timer.handlePresetChange('pomodoro'));
    expect([a.timer.askedPreset, a.timer.isBreak, a.timer.timeLeft]).toEqual([null, true, 300]);
  });

  it('leaves the session alone when the preset asked about was deleted elsewhere', () => {
    localStorage.setItem('focusTimerPresets', JSON.stringify([{ id: 'thesis', name: 'Thesis', color: '#123456', workTime: 3000, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 }]));
    const a = openTab();
    press(() => a.timer.toggleTimer());
    seconds(600);
    press(() => a.timer.handlePresetChange('thesis'));
    press(() => localStorage.setItem('focusTimerPresets', '[]'));
    press(() => a.timer.confirmPresetChange());
    expect([a.timer.askedPreset, a.timer.isRunning, a.timer.timeLeft, a.timer.selectedPreset]).toEqual([null, true, 900, 'pomodoro']);
    expect(localStorage.getItem('selectedFocusPreset')).not.toBe('thesis');
  });

  it('goes away when the session is reset in another tab, and never ends the next one', () => {
    const a = start();
    const b = openTab();
    pressUnheard(() => b.timer.resetTimer());
    pressUnheard(() => b.timer.toggleTimer());
    press(() => a.timer.confirmPresetChange());
    expect([a.timer.askedPreset, a.timer.isRunning, a.timer.selectedPreset]).toEqual([null, true, 'pomodoro']);
  });
});
