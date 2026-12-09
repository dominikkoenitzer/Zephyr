import { it, expect, vi, beforeEach } from 'vitest';
import { toast } from 'sonner';
import { clearCompletedWithUndo, deleteTaskWithUndo } from './taskActions';
import { localStorageService } from '../services/localStorage';
vi.mock('sonner', () => ({ toast: vi.fn() }));
const t = (id) => ({ id, title: id, completed: false, tags: [], subtasks: [], dueDate: null, priority: 'medium' });
const ids = () => localStorageService.getTasks().map((x) => x.id);
/** Delete each id in turn and return its Undo handler. */
const deleteAll = (list) =>
  list.map((id) => {
    deleteTaskWithUndo(id);
    return toast.mock.calls.at(-1)[1].action.onClick;
  });
/** Every ordering of the given items. */
const orders = (items) =>
  items.length <= 1
    ? [items]
    : items.flatMap((x, i) => orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]));

beforeEach(() => {
  localStorage.clear();
  toast.mockClear();
});

it('probe: two deletes undone in the order they were made', () => {
  localStorageService.saveTasks([t('a'), t('b'), t('c'), t('d')]);
  deleteTaskWithUndo('c');
  const undoC = toast.mock.calls.at(-1)[1].action.onClick;
  deleteTaskWithUndo('a');
  const undoA = toast.mock.calls.at(-1)[1].action.onClick;
  undoC(); undoA();
  expect(localStorageService.getTasks().map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
});

it('two deletes undone in the reverse order', () => {
  localStorageService.saveTasks([t('a'), t('b'), t('c'), t('d')]);
  const [undoC, undoA] = deleteAll(['c', 'a']);
  undoA(); undoC();
  expect(ids()).toEqual(['a', 'b', 'c', 'd']);
});

it.each(orders([0, 1, 2]).map((o) => [o.join(',')]))('three deletes undone in the order %s', (key) => {
  const start = ['a', 'b', 'c', 'd', 'e'];
  orders(['a', 'c', 'e']).forEach((deleted) => {
    localStorageService.saveTasks(start.map(t));
    const undos = deleteAll(deleted);
    key.split(',').forEach((i) => undos[i]());
    expect(ids(), `deleted ${deleted}, undo ${key}`).toEqual(start);
  });
});

it('a delete whose neighbour was deleted too, undone in either order', () => {
  [[0, 1], [1, 0]].forEach((undoOrder) => {
    localStorageService.saveTasks([t('a'), t('b'), t('c'), t('d')]);
    const undos = deleteAll(['b', 'c']);
    undoOrder.forEach((i) => undos[i]());
    expect(ids(), `undo ${undoOrder}`).toEqual(['a', 'b', 'c', 'd']);
  });
});

it('a delete whose neighbour was deleted and never restored', () => {
  localStorageService.saveTasks([t('a'), t('b'), t('c'), t('d')]);
  const [, undoC] = deleteAll(['b', 'c']);
  undoC();
  expect(ids()).toEqual(['a', 'c', 'd']);
});

it('a delete and a clear of completed tasks undone in either order', () => {
  [[0, 1], [1, 0]].forEach((undoOrder) => {
    localStorageService.saveTasks([t('a'), { ...t('b'), completed: true }, t('c'), t('d')]);
    const [undoC] = deleteAll(['c']);
    clearCompletedWithUndo();
    const undos = [undoC, toast.mock.calls.at(-1)[1].action.onClick];
    undoOrder.forEach((i) => undos[i]());
    expect(ids(), `undo ${undoOrder}`).toEqual(['a', 'b', 'c', 'd']);
  });
});

it('falls back to the old index when no task it knew is left', () => {
  localStorageService.saveTasks([t('a'), t('b'), t('c')]);
  const [undoB] = deleteAll(['b']);
  localStorageService.saveTasks([t('x'), t('y'), t('z')]);
  undoB();
  expect(ids()).toEqual(['x', 'b', 'y', 'z']);
});
