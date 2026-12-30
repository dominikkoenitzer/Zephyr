import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const type = (input, value) => {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const task = localStorageService.addTask({ title: 'Call the bank' });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[`/tasks?task=${task.id}`]}>
        <TaskList />
      </MemoryRouter>
    );
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

const save = () => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Save');
const title = () => document.getElementById('edit-task-title');

describe('Edit task with no title', () => {
  it.each([['empty', ''], ['spaces only', '   ']])('shows Save as unavailable when the title is %s', (_, value) => {
    type(title(), value);
    expect(save().disabled).toBe(true);
    expect(localStorageService.getTasks()[0].title).toBe('Call the bank');
  });

  it('offers Save again once a title is typed back', () => {
    type(title(), '');
    type(title(), 'Call the bank at nine');
    expect(save().disabled).toBe(false);
    act(() => save().click());
    expect(localStorageService.getTasks()[0].title).toBe('Call the bank at nine');
    expect(title()).toBeNull();
  });
});
