import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }) }));

const { default: TaskList } = await import('./TaskList');
const { localStorageService } = await import('../../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const FULL = 'Storage is full. Delete something and try again.';
const task = (id, title) => ({
  id, title, dueDate: null, completed: false, priority: 'medium', tags: [], description: '', subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z',
});

let container;
let root;

const openList = () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/tasks']}>
        <TaskList />
      </MemoryRouter>
    );
  });
};

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const press = (el) => { act(() => el.focus()); act(() => el.click()); };
const type = (el, text) => {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  act(() => {
    setValue.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

/** The store takes no more task writes, the way a browser behaves when its quota is used up. */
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
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  toast.mockClear();
  toast.error.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.restoreAllMocks();
});

describe('the task list when the store will not take a write', () => {
  it('says so when a new task cannot be added', async () => {
    openList();
    fillTheStore();

    const field = container.querySelector('input[placeholder]');
    type(field, 'Stand-in task');
    press(container.querySelector('form button[type="submit"]') ?? field.form.querySelector('button'));
    await settle();

    expect(toast.error).toHaveBeenCalledWith(FULL);
  });

  it('says so when a task cannot be ticked', async () => {
    localStorageService.saveTasks([task('a', 'Stand-in task')]);
    openList();
    await settle();
    fillTheStore();

    press(container.querySelector('[data-task-check="a"]'));
    await settle();

    expect(toast.error).toHaveBeenCalledWith(FULL);
  });

  it('says so when an edit cannot be saved, and keeps the editor open', async () => {
    localStorageService.saveTasks([task('a', 'Stand-in task')]);
    openList();
    await settle();

    press(container.querySelector('button[aria-label^="Edit"]'));
    await settle();
    fillTheStore();

    const title = document.getElementById('edit-task-title');
    type(title, 'Stand-in task, renamed');
    press([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Save'));
    await settle();

    expect(toast.error).toHaveBeenCalledWith(FULL);
    expect(document.getElementById('edit-task-title')).not.toBeNull();
  });

  it('says nothing about a full store when the edited task was deleted in another tab', async () => {
    localStorageService.saveTasks([task('a', 'Stand-in task')]);
    openList();
    await settle();

    press(container.querySelector('button[aria-label^="Edit"]'));
    await settle();
    act(() => { localStorageService.saveTasks([]); });
    await settle();

    const title = document.getElementById('edit-task-title');
    type(title, 'Stand-in task, renamed');
    press([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Save'));
    await settle();

    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says nothing while the store still takes writes', async () => {
    openList();

    const field = container.querySelector('input[placeholder]');
    type(field, 'Stand-in task');
    press(field.form.querySelector('button'));
    await settle();

    expect(toast.error).not.toHaveBeenCalled();
    expect(localStorageService.getTasks()).toHaveLength(1);
  });
});
