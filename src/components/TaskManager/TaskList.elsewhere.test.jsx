import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The editor holds a copy of the task; another tab changes the stored one while it is open.
const task = (id, title, extra = {}) => ({
  id, title, description: '', priority: 'medium', dueDate: '2027-03-20', completed: false, tags: [], subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z', ...extra,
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

const type = (input, value) => {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

const button = (label) => document.querySelector(`button[aria-label='${label}']`);
const save = () => act(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Save').click());
const pick = ({ id, title, description, priority, dueDate, completed }) => ({ id, title, description, priority, dueDate, completed });
const stored = () => localStorageService.getTasks().map(pick);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

describe('the task editor when the task changed in another tab', () => {
  it('writes only the description typed here and keeps the title and day set elsewhere', () => {
    localStorageService.saveTasks([task('task-a', 'Send the invoice')]);
    openList();
    act(() => button('Edit "Send the invoice"').click());

    act(() => {
      localStorageService.updateTask('task-a', { title: 'Send the invoice to the printer', dueDate: '2027-03-10' });
    });
    type(document.getElementById('edit-task-description'), 'Two copies');
    save();

    expect(stored()).toEqual([{
      id: 'task-a', title: 'Send the invoice to the printer', description: 'Two copies',
      priority: 'medium', dueDate: '2027-03-10', completed: false,
    }]);
    expect(document.getElementById('edit-task-title')).toBeNull();
  });

  it('keeps a priority set elsewhere when only the title is changed here, and a day cleared here stays cleared', () => {
    localStorageService.saveTasks([task('task-a', 'Send the invoice'), task('task-b', 'Order paper')]);
    openList();
    act(() => button('Edit "Order paper"').click());

    act(() => {
      localStorageService.updateTask('task-b', { priority: 'high', description: 'A4, white' });
      localStorageService.updateTask('task-a', { title: 'Send the invoice today' });
    });
    type(document.getElementById('edit-task-title'), 'Order more paper');
    save();

    act(() => button('Edit "Order more paper"').click());
    act(() => { localStorageService.updateTask('task-b', { description: 'A4, white, 500 sheets' }); });
    act(() => document.querySelector('[role="dialog"] button[aria-label="Clear selected date"]').click());
    save();

    expect(stored()).toEqual([
      { id: 'task-a', title: 'Send the invoice today', description: '', priority: 'medium', dueDate: '2027-03-20', completed: false },
      { id: 'task-b', title: 'Order more paper', description: 'A4, white, 500 sheets', priority: 'high', dueDate: null, completed: false },
    ]);
  });

  it('saves the edit and puts the task back when it was deleted in another tab', () => {
    localStorageService.saveTasks([task('task-a', 'Send the invoice'), task('task-b', 'Order paper')]);
    openList();
    act(() => button('Edit "Order paper"').click());

    act(() => { localStorageService.deleteTask('task-b'); });
    type(document.getElementById('edit-task-description'), 'A4, white');
    save();

    expect(stored()).toEqual([
      pick(task('task-a', 'Send the invoice')),
      { ...pick(task('task-b', 'Order paper')), description: 'A4, white' },
    ]);
    expect(document.getElementById('edit-task-title')).toBeNull();
    expect(localStorageService.getClearedTasks()).toEqual([]);
  });

  it('closes after putting back a task deleted elsewhere while another row held the focus', () => {
    localStorageService.saveTasks([task('task-a', 'Send the invoice'), task('task-b', 'Order paper')]);
    openList();
    act(() => button('Edit "Send the invoice"').focus());
    act(() => button('Edit "Order paper"').click());

    act(() => { localStorageService.deleteTask('task-b'); });
    type(document.getElementById('edit-task-description'), 'A4, white');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    save();

    expect(errors).not.toHaveBeenCalled();
    expect(stored().map((t) => t.description)).toEqual(['', 'A4, white']);
    expect(document.getElementById('edit-task-title')).toBeNull();
  });

  it('hands focus to the row put back when its own Edit button opened the editor', async () => {
    localStorageService.saveTasks([task('task-a', 'Send the invoice'), task('task-b', 'Order paper')]);
    openList();
    const opener = button('Edit "Order paper"');
    act(() => opener.focus());
    act(() => opener.click());

    act(() => { localStorageService.deleteTask('task-b'); });
    type(document.getElementById('edit-task-description'), 'A4, white');
    save();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(document.getElementById('edit-task-title')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('[data-task-check="task-b"]'));
  });

  it('closes without putting the task back when nothing was changed, and focus goes to the quick add', async () => {
    localStorageService.saveTasks([task('task-a', 'Send the invoice'), task('task-b', 'Order paper')]);
    openList();
    const opener = button('Edit "Order paper"');
    act(() => opener.focus());
    act(() => opener.click());

    act(() => { localStorageService.deleteTask('task-b'); });
    save();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(stored().map((t) => t.id)).toEqual(['task-a']);
    expect(document.getElementById('edit-task-title')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('input[aria-label="Add a task"]'));
  });

  it('saves into the twin that was opened when two old tasks share an id and the opened one changed elsewhere', () => {
    const OLD_ID = '1700000000000';
    localStorageService.saveTasks([task(OLD_ID, 'Water the plants', { description: 'Kitchen first' }), task(OLD_ID, 'Book the dentist')]);
    openList();
    act(() => button('Edit "Book the dentist"').click());

    act(() => {
      const twin = localStorageService.getTasks()[1];
      localStorageService.updateTask(OLD_ID, { priority: 'high' }, twin);
    });
    type(document.getElementById('edit-task-title'), 'Book the dentist for May');
    save();

    expect(stored()).toEqual([
      pick(task(OLD_ID, 'Water the plants', { description: 'Kitchen first' })),
      { ...pick(task(OLD_ID, 'Book the dentist for May')), priority: 'high' },
    ]);
  });
});
