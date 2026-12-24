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
const { localStorageService } = await import('../../services/localStorage');
const { notificationService } = await import('../../services/notificationService');
const { toast } = await import('sonner');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container; let root; let timer;
const Harness = () => { timer = usePomodoro(); return null; };
const mount = (path = '/focus') => {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  act(() => { root.render(<MemoryRouter initialEntries={[path]}><Harness /></MemoryRouter>); });
};

describe('usePomodoro, Z2 and Z3', () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 30, 9, 0)); });
  afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });

  it('Resume on a paused break resumes the break', () => {
    localStorageService.saveTimerState({ timeLeft: 180, isRunning: false, isBreak: true, pomodorosCompleted: 1,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300, longBreak: false });
    mount('/focus?start=1');
    expect([timer.isBreak, timer.timeLeft, timer.isRunning]).toEqual([true, 180, true]);
  });

  it('a break that is only waiting still gives way to a focus session', () => {
    localStorageService.saveTimerState({ timeLeft: 300, isRunning: false, isBreak: true, pomodorosCompleted: 1,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300, longBreak: false });
    mount('/focus?start=1');
    expect([timer.isBreak, timer.isRunning]).toEqual([false, true]);
  });

  it('New then Save keeps the preset, and a later Cancel of an edit does not take it back', () => {
    mount();
    act(() => timer.handleCreatePreset());
    act(() => timer.handleSavePreset());
    const id = timer.presets.at(-1).id;
    expect(id).toMatch(/^custom-/);
    act(() => { timer.setEditingPreset(timer.presets.at(-1)); timer.setIsSettingsOpen(true); });
    act(() => timer.cancelPresetEdit());
    expect(timer.presets.map((p) => p.id)).toContain(id);
  });

  it('New then Cancel leaves no preset behind and keeps the choice', () => {
    mount();
    const before = timer.presets.map((p) => p.id);
    const chosen = localStorage.getItem('selectedFocusPreset');
    act(() => timer.handleCreatePreset());
    act(() => timer.cancelPresetEdit());
    expect(timer.presets.map((p) => p.id)).toEqual(before);
    expect(JSON.stringify(JSON.parse(localStorage.getItem('focusTimerPresets') || '[]').map((p) => p.id))).not.toMatch(/custom-/);
    expect(localStorage.getItem('selectedFocusPreset') ?? 'pomodoro').toBe(chosen ?? 'pomodoro');
  });

  it('New during a waiting break keeps it a break of the new preset', () => {
    localStorageService.saveTimerState({ timeLeft: 300, isRunning: false, isBreak: true, pomodorosCompleted: 1,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300, longBreak: false });
    mount();
    act(() => timer.handleCreatePreset());
    expect([timer.isBreak, timer.timeLeft, timer.currentSessionTime]).toEqual([true, 300, 300]);
    expect(localStorageService.getTimerState().sessionTotal).toBe(300);
  });
});

describe('presets the browser does not take', () => {
  const reading = { id: 'reading', name: 'Reading', color: '#123456', workTime: 1200, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
  const writing = { ...reading, id: 'writing', name: 'Writing', workTime: 2400 };
  const ids = () => timer.presets.map((p) => p.id);
  const refuse = (name) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('No.', name); });
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    localStorage.setItem('focusTimerPresets', JSON.stringify([reading, writing]));
    localStorage.setItem('selectedFocusPreset', 'reading');
    mount();
  });
  afterEach(() => { vi.restoreAllMocks(); act(() => root.unmount()); container.remove(); });

  it('a preset edit that did not fit leaves the dialog open and says why', () => {
    act(() => { timer.setEditingPreset(reading); timer.setNewPresetName('Long read'); timer.setIsSettingsOpen(true); });
    refuse('QuotaExceededError');
    act(() => timer.handleSavePreset());
    expect(toast.error).toHaveBeenCalledWith('Storage is full. Delete something and try again.');
    expect([timer.isSettingsOpen, timer.newPresetName]).toEqual([true, 'Long read']);
    expect(timer.currentPreset.name).toBe('Reading');
  });

  it('a new preset that did not fit is not made', () => {
    const before = ids();
    refuse('QuotaExceededError');
    act(() => timer.handleCreatePreset());
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect([ids(), timer.isSettingsOpen]).toEqual([before, false]);
  });

  it('a choice in a browser that blocks site data holds for the visit, without a word', () => {
    refuse('SecurityError');
    act(() => timer.handlePresetChange('writing'));
    expect([timer.selectedPreset, timer.timeLeft]).toEqual(['writing', 2400]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('a delete that was not saved leaves the preset where it is', () => {
    refuse('QuotaExceededError');
    act(() => timer.handleDeletePreset('reading'));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect([ids().includes('reading'), timer.selectedPreset]).toEqual([true, 'reading']);
  });

  it('Start opens the sound while the click still counts', () => {
    act(() => timer.toggleTimer());
    expect(notificationService.unlockSound).toHaveBeenCalledTimes(1);
    act(() => timer.toggleTimer());
    expect(notificationService.unlockSound).toHaveBeenCalledTimes(1);
  });
});
