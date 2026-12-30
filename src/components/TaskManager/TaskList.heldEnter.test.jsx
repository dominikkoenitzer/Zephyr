import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const render = (tasks) => {
  localStorageService.saveTasks(tasks);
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

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

// A held Enter: the first keydown and its repeats go to whatever has focus, each followed by the click a browser makes unless the keydown was cancelled.
const holdEnter = (el, repeats) => {
  act(() => el.focus());
  for (let i = 0; i <= repeats; i += 1) {
    const target = document.activeElement;
    const event = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat: i > 0, bubbles: true, cancelable: true });
    act(() => { target.dispatchEvent(event); });
    if (!event.defaultPrevented) act(() => target.click());
  }
};

const task = (id, title, completed = false) => ({ id, title, completed, tags: [], createdAt: `2026-10-27T08:0${id.slice(1)}:00.000Z` });
const stored = () => localStorageService.getTasks();
const button = (label) => container.querySelector(`button[aria-label='${label}']`);

describe('TaskList under a held Enter', () => {
  it('completes one task when Enter is held on its check button, and focus still moves on', () => {
    render([task('t1', 'Call the bank'), task('t2', 'Water the plants'), task('t3', 'Pay the rent')]);
    holdEnter(button('Mark "Call the bank" complete'), 5);
    expect(stored().filter((t) => t.completed).map((t) => t.id)).toEqual(['t1']);
    expect(document.activeElement).toBe(button('Mark "Water the plants" complete'));
  });

  it('deletes one task and completes nothing when Enter is held on Delete', () => {
    render([task('t1', 'Call the bank'), task('t2', 'Water the plants'), task('t3', 'Pay the rent')]);
    holdEnter(button('Delete "Call the bank"'), 5);
    expect(stored().map((t) => [t.id, t.completed])).toEqual([['t2', false], ['t3', false]]);
    expect(document.activeElement).toBe(button('Mark "Water the plants" complete'));
  });

  it('reopens one finished task when Enter is held on its check button', () => {
    render([task('t1', 'Call the bank', true), task('t2', 'Water the plants', true), task('t3', 'Pay the rent', true)]);
    act(() => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Show').click());
    holdEnter(button('Mark "Call the bank" not complete'), 5);
    expect(stored().filter((t) => !t.completed).map((t) => t.id)).toEqual(['t1']);
    expect(document.activeElement).toBe(button('Mark "Water the plants" not complete'));
  });

  it('deletes one finished task and reopens nothing when Enter is held on its Delete', () => {
    render([task('t1', 'Call the bank', true), task('t2', 'Water the plants', true), task('t3', 'Pay the rent', true)]);
    act(() => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Show').click());
    holdEnter(button('Delete "Call the bank"'), 5);
    expect(stored().map((t) => [t.id, t.completed])).toEqual([['t2', true], ['t3', true]]);
  });

  it('still takes a fresh press on the row focus was handed to', () => {
    render([task('t1', 'Call the bank'), task('t2', 'Water the plants'), task('t3', 'Pay the rent')]);
    holdEnter(button('Mark "Call the bank" complete'), 3);
    holdEnter(document.activeElement, 3);
    expect(stored().filter((t) => t.completed).map((t) => t.id)).toEqual(['t1', 't2']);
    expect(document.activeElement).toBe(button('Mark "Pay the rent" complete'));
  });
});
