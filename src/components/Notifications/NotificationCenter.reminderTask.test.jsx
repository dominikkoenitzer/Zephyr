import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import NotificationCenter from './NotificationCenter';
import TaskList from '../TaskManager/TaskList';
import { localStorageService } from '../../services/localStorage';
import { notificationService } from '../../services/notificationService';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// A reminder clicked while the list was left on a view or tag that leaves its task out.
const task = (id, title, extra = {}) => ({
  id, title, description: '', priority: 'medium', dueDate: null, completed: false, tags: [], subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z', ...extra,
});

let container;
let root;

const Where = () => {
  const location = useLocation();
  return <p data-where>{location.pathname + location.search}</p>;
};
const where = () => container.querySelector('[data-where]').textContent;

const open = (start) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[start]}>
        <NotificationCenter onClose={() => {}} />
        <Where />
        <Routes>
          <Route path="/" element={<p>Home</p>} />
          <Route path="/tasks" element={<TaskList />} />
          <Route path="/focus" element={<p>Focus</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
};

const remind = (taskId, title, text, path = '/tasks') =>
  notificationService.createNotification('task', title, text, { type: 'navigate', path }, { taskId }, `task:${taskId}:${title}`);
const click = (text) => {
  const message = [...container.querySelectorAll('[data-notification-panel] div')].find((d) => d.textContent === text);
  act(() => message.parentElement.querySelector('button').click());
};
const shown = () => [...container.querySelectorAll('[data-task-check]')].map((b) => b.closest('li').querySelector('p button').textContent);

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(notificationService, 'playNotificationSound').mockImplementation(() => {});
  localStorageService.saveTasks([
    task('rent', 'Pay rent', { dueDate: '2026-12-09' }),
    task('memo', 'Draft the memo', { tags: ['work'] }),
    task('books', 'Return the library books', { dueDate: '2026-12-02' }),
  ]);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a reminder about a task, clicked', () => {
  it('shows its task when the list was left on No date', () => {
    remind('rent', 'Task due today', 'Pay rent is due today');
    localStorageService.saveViewPrefs({ taskView: 'undated' });
    open('/');
    click('Pay rent is due today');
    expect(where().split('?')[0]).toBe('/tasks');
    expect(shown()).toContain('Pay rent');
  });

  it('shows its task when the list is the page already open, filtered by another tag', () => {
    remind('rent', 'Task due today', 'Pay rent is due today');
    localStorageService.saveViewPrefs({ taskTag: 'work' });
    open('/tasks');
    expect(shown()).toEqual(['Draft the memo']);
    click('Pay rent is due today');
    expect(shown()).toContain('Pay rent');
  });

  it('shows its task when a stored reminder no longer matches the day the task has now', () => {
    remind('books', 'Task due soon', 'Return the library books is due in 2 days');
    localStorageService.saveViewPrefs({ taskView: 'upcoming' });
    open('/');
    click('Return the library books is due in 2 days');
    expect(shown()).toContain('Return the library books');
  });

  it('shows the right task each time, also with the filter changed in between', () => {
    remind('rent', 'Task due today', 'Pay rent is due today');
    remind('books', 'Task overdue', 'Return the library books was due 7 days ago');
    localStorageService.saveViewPrefs({ taskTag: 'work' });
    open('/tasks');
    click('Pay rent is due today');
    expect(shown()).toContain('Pay rent');
    const undated = [...container.querySelectorAll('[role="group"][aria-label="Filter tasks"] button')].find((b) => b.textContent.startsWith('No date'));
    act(() => undated.click());
    expect(shown()).toEqual(['Draft the memo']);
    click('Pay rent is due today');
    expect(shown()).toContain('Pay rent');
    click('Return the library books was due 7 days ago');
    expect(shown()).toContain('Return the library books');
  });

  it('still opens the plain list when its task is gone, and other reminders go where they always went', () => {
    remind('gone', 'Task due today', 'Buy stamps is due today');
    notificationService.createNotification('timer', 'Session complete', 'Time for a break', { type: 'navigate', path: '/focus' }, {}, 'timer:1');
    open('/');
    click('Buy stamps is due today');
    expect(where()).toBe('/tasks');
    click('Time for a break');
    expect(where()).toBe('/focus');
  });
});
