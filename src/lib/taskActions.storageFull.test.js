import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { toast } from 'sonner';
import { clearCompletedWithUndo, deleteTaskWithUndo, toggleTaskCompleted } from './taskActions';
import { localStorageService } from '../services/localStorage';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const task = (id, completed = false) => ({ id, title: `Task ${id}`, completed, tags: [], subtasks: [] });
const FULL = 'Storage is full. Delete something and try again.';

/** The store takes no more writes, the way a browser behaves when its quota is used up. */
const fillTheStore = () => {
  const real = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
    if (key === 'zephyr_tasks') {
      const full = new Error('The quota has been exceeded.');
      full.name = 'QuotaExceededError';
      throw full;
    }
    return real.call(this, key, value);
  });
};

beforeEach(() => {
  localStorage.clear();
  toast.mockClear();
  toast.error.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a task write the store will not take', () => {
  it('says so when a task cannot be deleted', () => {
    localStorageService.saveTasks([task('a'), task('b')]);
    fillTheStore();

    expect(deleteTaskWithUndo('a')).toBeNull();
    expect(toast.error).toHaveBeenCalledWith(FULL);
  });

  it('says so when the completed tasks cannot be cleared', () => {
    localStorageService.saveTasks([task('a', true), task('b')]);
    fillTheStore();

    expect(clearCompletedWithUndo()).toBe(0);
    expect(toast.error).toHaveBeenCalledWith(FULL);
  });

  it('says so when a task cannot be ticked', () => {
    localStorageService.saveTasks([task('a')]);
    fillTheStore();

    expect(toggleTaskCompleted('a')).toBeNull();
    expect(toast.error).toHaveBeenCalledWith(FULL);
  });

  it('says nothing while the store still takes writes', () => {
    localStorageService.saveTasks([task('a', true)]);

    deleteTaskWithUndo('a');
    expect(toast.error).not.toHaveBeenCalled();
  });
});
