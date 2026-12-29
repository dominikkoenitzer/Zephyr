import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { clearCompletedWithUndo, deleteTaskWithUndo } from './taskActions';
import { localStorageService } from '../services/localStorage';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const undo = () => toast.mock.calls.at(-1)[1].action.onClick;
const titles = () => localStorageService.getTasks().map((t) => t.title);
// Ids were once a bare timestamp, so a list saved then can hold two tasks with one id.
const OLD_ID = '1700000000000';

beforeEach(() => {
  localStorage.clear();
  toast.mockClear();
  localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [
    { id: OLD_ID, title: 'A', completed: true, completedAt: '2026-10-01T08:00:00.000Z', tags: [] },
    { id: OLD_ID, title: 'B', completed: false, tags: [] },
  ] }));
});

describe('Undo with two tasks that share an id', () => {
  it('brings back the finished task Clear completed took', () => {
    clearCompletedWithUndo();
    expect(titles()).toEqual(['B']);
    const event = { preventDefault: vi.fn() };
    undo()(event);
    expect(titles()).toEqual(['A', 'B']);
    undo()(event);
    expect(titles()).toEqual(['A', 'B']);
  });

  it('puts the task back after its twin when it stood after it', () => {
    localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [
      { id: OLD_ID, title: 'B', completed: false, tags: [] },
      { id: OLD_ID, title: 'A', completed: true, completedAt: '2026-10-01T08:00:00.000Z', tags: [] },
    ] }));
    clearCompletedWithUndo();
    undo()({ preventDefault: vi.fn() });
    expect(titles()).toEqual(['B', 'A']);
  });

  it('brings back the deleted task', () => {
    deleteTaskWithUndo(OLD_ID);
    expect(titles()).toEqual(['B']);
    undo()();
    undo()();
    expect(titles()).toEqual(['A', 'B']);
  });

  it.each([['first', [0, 1]], ['last', [1, 0]]])('brings both back when both were deleted, undone %s one first', (_, presses) => {
    deleteTaskWithUndo(OLD_ID);
    const first = undo();
    deleteTaskWithUndo(OLD_ID);
    const undos = [first, undo()];
    expect(titles()).toEqual([]);
    presses.forEach((i) => undos[i]());
    expect(titles().sort()).toEqual(['A', 'B']);
  });

  it('puts the task back where it stood when another task was between the two', () => {
    localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [
      { id: OLD_ID, title: 'B', completed: false, tags: [] },
      { id: 'other', title: 'C', completed: false, tags: [] },
      { id: OLD_ID, title: 'A', completed: true, completedAt: '2026-10-01T08:00:00.000Z', tags: [] },
    ] }));
    clearCompletedWithUndo();
    undo()({ preventDefault: vi.fn() });
    expect(titles()).toEqual(['B', 'C', 'A']);
  });
});
