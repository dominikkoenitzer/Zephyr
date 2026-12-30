import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// A task typed into the quick add while a view or tag filter is on.
const task = (id, title, extra = {}) => ({
  id, title, description: '', priority: 'medium', dueDate: null, completed: false, tags: [], subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z', ...extra,
});

let container;
let root;

const openList = (path = '/tasks') => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <TaskList />
      </MemoryRouter>
    );
  });
};

const field = () => container.querySelector('input[aria-label="Add a task"]');
const add = (text) => {
  const input = field();
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  act(() => {
    setValue.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => input.form.requestSubmit());
};
const shown = () => [...container.querySelectorAll('[data-task-check]')].map((b) => b.closest('li').querySelector('p button').textContent);
const pressed = (group) =>
  [...container.querySelectorAll(`[role="group"][aria-label="${group}"] button[aria-pressed="true"]`)].map((b) => [...b.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(''));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  localStorageService.saveTasks([
    task('late', 'Return the library books', { dueDate: '2026-12-01', tags: ['work'] }),
    task('now', 'Water the plants', { dueDate: '2026-12-09', tags: ['home'] }),
  ]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

describe('a task added while a filter would hide it', () => {
  it('is on screen after adding it with no date under Overdue', () => {
    localStorageService.saveViewPrefs({ taskView: 'overdue' });
    openList();
    add('Call the plumber');
    expect(shown()).toContain('Call the plumber');
    expect(field().value).toBe('');
  });

  it('is on screen after adding it for tomorrow under Today', () => {
    localStorageService.saveViewPrefs({ taskView: 'today' });
    openList();
    add('Pay rent tomorrow');
    expect(shown()).toContain('Pay rent');
  });

  it('is on screen after adding it without the tag the list is filtered by', () => {
    localStorageService.saveViewPrefs({ taskTag: 'work' });
    openList();
    add('Buy milk');
    expect(shown()).toContain('Buy milk');
  });

  it('is on screen when the list was opened from New task with an old filter on', () => {
    localStorageService.saveViewPrefs({ taskView: 'undated', taskTag: 'home' });
    openList('/tasks?new=1');
    add('Pay rent tomorrow');
    expect(shown()).toContain('Pay rent');
  });

  it('keeps showing each of several tasks typed in a row', () => {
    localStorageService.saveViewPrefs({ taskView: 'overdue', taskTag: 'work' });
    openList();
    add('Call the plumber');
    add('Buy milk #home');
    add('Pay rent tomorrow');
    expect(shown()).toEqual(expect.arrayContaining(['Call the plumber', 'Buy milk', 'Pay rent']));
    expect(document.activeElement).toBe(field());
  });

  it('drops only the filter that hid it, so a matching tag stays on', () => {
    localStorageService.saveViewPrefs({ taskView: 'overdue', taskTag: 'work' });
    openList();
    add('Call the plumber #work');
    expect(shown()).toContain('Call the plumber');
    expect(pressed('Filter by tag')).toEqual(['#work']);
  });
});

describe('a task added with a tag the list was filtered by long ago', () => {
  it('leaves every other task in sight', () => {
    localStorageService.saveViewPrefs({ taskTag: 'gym' });
    openList();
    add('Run #gym');
    expect(shown()).toEqual(expect.arrayContaining(['Return the library books', 'Water the plants', 'Run']));
    expect(pressed('Filter by tag')).not.toContain('#gym');
    expect(localStorageService.getViewPrefs().taskTag).toBe('');
  });
});

describe('a task added that the filter already shows', () => {
  it('leaves the view and the tag as they were', () => {
    localStorageService.saveViewPrefs({ taskView: 'today', taskTag: 'home' });
    openList();
    add('Feed the cat today #home');
    expect(shown()).toEqual(['Water the plants', 'Feed the cat']);
    expect(pressed('Filter tasks')).toEqual(['Today']);
    expect(pressed('Filter by tag')).toEqual(['#home']);
    expect(localStorageService.getViewPrefs()).toMatchObject({ taskView: 'today', taskTag: 'home' });
  });
});
