import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), showOsNotification: vi.fn() },
}));

const { finishPhase } = await import('./focusTimer');
const { localStorageService } = await import('./localStorage');
const { toast } = await import('sonner');

// Ids were once a bare timestamp, so an old list can hold two tasks with one id.
const OLD_ID = '1700000000000';
const preset = { workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
const finishWith = (sessionTask) =>
  finishPhase({ isBreak: false, completed: 0, preset, selectedPreset: 'pomodoro', sessionTask, endedAt: Date.now() - 1000 });
/** Press "Mark done" the way the toast does, and report whether the toast stays open. */
const pressMarkDone = () => {
  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  toast.success.mock.calls.at(-1)[1].action.onClick(event);
  return event.defaultPrevented;
};
const done = () => localStorageService.getTasks().map(({ title, completed }) => ({ title, completed }));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => vi.restoreAllMocks());

describe('"Mark done" on the notice after a focus session', () => {
  it('ticks the task that was focused, not its twin with the same id', () => {
    localStorageService.saveTasks([
      { id: OLD_ID, title: 'Water the plants', completed: false },
      { id: OLD_ID, title: 'Book the dentist', completed: false },
    ]);
    finishWith({ id: OLD_ID, title: 'Book the dentist' });

    expect(pressMarkDone()).toBe(false);
    expect(done()).toEqual([
      { title: 'Water the plants', completed: false },
      { title: 'Book the dentist', completed: true },
    ]);
  });

  it('says so and stays open when the store refuses the write, and works on the next press', () => {
    localStorageService.saveTasks([{ id: 'task-a', title: 'Book the dentist', completed: false }]);
    finishWith({ id: 'task-a', title: 'Book the dentist' });
    const real = Storage.prototype.setItem;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (key === 'zephyr_tasks') throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
      return real.call(this, key, value);
    });

    expect(pressMarkDone()).toBe(true);
    expect(toast.error).toHaveBeenCalledWith('Storage is full. Delete something and try again.');
    expect(done()).toEqual([{ title: 'Book the dentist', completed: false }]);

    vi.restoreAllMocks();
    expect(pressMarkDone()).toBe(false);
    expect(done()).toEqual([{ title: 'Book the dentist', completed: true }]);
  });

  it('says nothing about storage when the task was deleted meanwhile', () => {
    localStorageService.saveTasks([{ id: 'task-a', title: 'Book the dentist', completed: false }]);
    finishWith({ id: 'task-a', title: 'Book the dentist' });
    localStorageService.deleteTask('task-a');

    pressMarkDone();
    expect(toast.error).not.toHaveBeenCalled();
    expect(done()).toEqual([]);
  });
});
