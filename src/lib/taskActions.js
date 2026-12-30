// Task mutations that come with their own undo. Both the task list and the
// ⌘K palette run these, so the toast copy and the restore behaviour stay in
// one place. An undo that silently reordered the list was the reason this
// moved out of the component.

import { toast } from 'sonner';
import { indexOfTask, localStorageService } from '../services/localStorage';

/** Says that a write did not go through, wherever something was not saved. */
export function warnStorageFull() {
  if (localStorageService.writeRefused) {
    toast.error('This browser is not letting Zephyr save. Allow site data and try again.');
    return;
  }
  toast.error('Storage is full. Delete something and try again.');
}

// The id order of the list each deleted task left, kept for the recent deletes only.
const orderAtDelete = new Map();
const KEPT_ORDERS = 50;

// Ids an older list held more than once; tasks saved long ago can share one.
const sharedIds = new Set();

const rememberOrder = (taskId, order) => {
  if (order.indexOf(taskId) !== order.lastIndexOf(taskId)) sharedIds.add(taskId);
  orderAtDelete.delete(taskId);
  orderAtDelete.set(taskId, order);
  if (orderAtDelete.size > KEPT_ORDERS) orderAtDelete.delete(orderAtDelete.keys().next().value);
};

/** True if `other` stood before `taskId` when either was deleted, undefined if neither knows. */
const stoodBefore = (other, taskId) => {
  const own = orderAtDelete.get(taskId) ?? [];
  const theirs = orderAtDelete.get(other) ?? [];
  const order = own.includes(other) ? own : theirs.includes(taskId) ? theirs : null;
  return order ? order.indexOf(other) < order.indexOf(taskId) : undefined;
};

/** Put a task into `tasks` next to the tasks it stood between, else at its old index. False if it was there already. */
const placeAt = (tasks, task, index) => {
  // A shared id does not say which task is back, so there the whole task is compared.
  const shared = sharedIds.has(task.id);
  if (tasks.some((t) => t.id === task.id && (!shared || JSON.stringify(t) === JSON.stringify(task)))) return false;
  // Nor does it say which of them stood where, so there the old index decides.
  const sides = shared ? [] : tasks.map((t) => stoodBefore(t.id, task.id));
  const lastBefore = sides.lastIndexOf(true);
  const firstAfter = sides.indexOf(false);
  const at = lastBefore !== -1 ? lastBefore + 1 : firstAfter !== -1 ? firstAfter : Math.min(index, tasks.length);
  tasks.splice(at, 0, task);
  return true;
};

/** Put tasks back, in the given order, with one write. False if the write failed. */
const restoreAll = (entries) => {
  const tasks = localStorageService.getTasks();
  const placed = entries.map(({ task, index }) => placeAt(tasks, task, index));
  return !placed.some(Boolean) || localStorageService.saveTasks(tasks);
};

/** An Undo that was not saved keeps its toast open, so it can be pressed again. */
const keepToastUnless = (saved, event) => {
  if (!saved) event?.preventDefault();
};

/** Delete one task, with an Undo that restores its original position. `original` picks it among tasks that share its id. */
export function deleteTaskWithUndo(taskId, original) {
  const tasks = localStorageService.getTasks();
  const index = indexOfTask(tasks, taskId, original);
  if (index === -1) return null;
  const order = tasks.map((t) => t.id);
  const [removed] = tasks.splice(index, 1);
  if (!localStorageService.saveTasks(tasks)) {
    warnStorageFull();
    return null;
  }
  rememberOrder(taskId, order);

  toast('Task deleted', {
    description: removed.title,
    action: { label: 'Undo', onClick: (event) => keepToastUnless(restoreAll([{ task: removed, index }]), event) },
  });
  return removed;
}

/** Delete every completed task at once, with an Undo for the whole batch. */
export function clearCompletedWithUndo() {
  const tasks = localStorageService.getTasks();
  const removed = tasks
    .map((task, index) => ({ task, index }))
    .filter(({ task }) => task.completed);

  if (removed.length === 0) {
    toast('Nothing to clear', { description: 'No completed tasks yet.' });
    return 0;
  }

  if (!localStorageService.saveTasks(tasks.filter((t) => !t.completed))) {
    warnStorageFull();
    return 0;
  }
  const order = tasks.map((t) => t.id);
  removed.forEach(({ task }) => rememberOrder(task.id, order));
  toast(`Cleared ${removed.length} completed task${removed.length === 1 ? '' : 's'}`, {
    action: {
      label: 'Undo',
      onClick: (event) => {
        // Re-insert in original order so earlier indices are valid again, with one write for all.
        keepToastUnless(restoreAll(removed), event);
      },
    },
  });
  return removed.length;
}

/** Toggle one task's completed flag. Returns the updated task. */
export function toggleTaskCompleted(taskId) {
  const task = localStorageService.getTasks().find((t) => t.id === taskId);
  if (!task) return null;
  const updated = localStorageService.updateTask(taskId, { completed: !task.completed });
  if (!updated) warnStorageFull();
  return updated;
}
