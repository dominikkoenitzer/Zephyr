import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Ids were once a bare timestamp, so a list saved then can hold two tasks with one id.
const OLD_ID = '1700000000000';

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
const stored = () => localStorageService.getTasks().map(({ title, description, completed }) => ({ title, description, completed }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [
    { id: OLD_ID, createdAt: '2023-11-14T22:13:20.000Z', completed: false, title: 'Water the plants', description: 'Kitchen first' },
    { id: OLD_ID, createdAt: '2023-11-14T22:13:20.000Z', completed: false, title: 'Book the dentist', description: '' },
  ], lastUpdated: 1700000000000 }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

describe('TaskList rows of two old tasks that share an id', () => {
  it('saves an edit to the task that was opened and leaves its twin as it was', () => {
    openList();
    act(() => button('Edit "Book the dentist"').click());
    type(document.getElementById('edit-task-title'), 'Book the dentist for May');
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save');
    act(() => save.click());

    expect(stored()).toEqual([
      { title: 'Water the plants', description: 'Kitchen first', completed: false },
      { title: 'Book the dentist for May', description: '', completed: false },
    ]);
  });

  it('marks the ticked task done, not its twin', () => {
    openList();
    act(() => button('Mark "Book the dentist" complete').click());

    expect(stored()).toEqual([
      { title: 'Water the plants', description: 'Kitchen first', completed: false },
      { title: 'Book the dentist', description: '', completed: true },
    ]);
  });

  it('deletes the task whose Delete was pressed, not its twin', () => {
    openList();
    act(() => button('Delete "Book the dentist"').click());

    expect(stored()).toEqual([
      { title: 'Water the plants', description: 'Kitchen first', completed: false },
    ]);
  });

  it('ticks the same task off and on again, and picks the right one of three with another task between', () => {
    localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [
      { id: OLD_ID, completed: false, title: 'Water the plants', description: 'Kitchen first' },
      { id: 'later', completed: false, title: 'Pay rent', description: '' },
      { id: OLD_ID, completed: false, title: 'Book the dentist', description: '' },
      { id: OLD_ID, completed: false, title: 'Call home', description: '' },
    ] }));
    openList();
    act(() => button('Mark "Book the dentist" complete').click());
    act(() => document.querySelector('button[aria-expanded="false"]').click());
    act(() => button('Mark "Book the dentist" not complete').click());
    act(() => button('Mark "Call home" complete').click());

    expect(stored()).toEqual([
      { title: 'Water the plants', description: 'Kitchen first', completed: false },
      { title: 'Pay rent', description: '', completed: false },
      { title: 'Book the dentist', description: '', completed: false },
      { title: 'Call home', description: '', completed: true },
    ]);
  });
});
