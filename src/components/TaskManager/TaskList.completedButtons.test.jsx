import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const TASKS = [
  { id: 'a1', title: 'Sort the spice rack', completed: false, tags: ['home'], createdAt: '2026-10-27T08:00:00.000Z' },
  { id: 'a2', title: 'Plan the picnic', completed: false, tags: [], createdAt: '2026-10-27T08:05:00.000Z' },
  { id: 'c1', title: 'Oil the bike chain', completed: true, completedAt: '2026-10-28T08:00:00.000Z', tags: [], createdAt: '2026-10-27T08:10:00.000Z' },
  { id: 'c2', title: 'Fold the laundry', completed: true, completedAt: '2026-10-28T09:00:00.000Z', tags: [], createdAt: '2026-10-27T08:15:00.000Z' },
];

const mount = () => {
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
  localStorageService.saveTasks(TASKS);
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const storedIds = () => localStorageService.getTasks().map((t) => t.id);
// A key press on a focused button is a click with no click count.
const press = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 })); });
const clickAt = (el, detail) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail })); });

describe('the Show and Clear buttons of the Completed section', () => {
  it('removes nothing when Show is pressed twice from the keyboard', () => {
    mount();
    const show = button('Show');
    show.focus();
    press(show);
    // The second Enter goes to whatever holds focus now.
    press(document.activeElement);
    expect(storedIds()).toEqual(['a1', 'a2', 'c1', 'c2']);
  });

  it('removes nothing when Show is double-clicked', () => {
    mount();
    clickAt(button('Show'), 1);
    // The second click of the pair lands on whatever button now stands in Show's place.
    const inPlace = container.querySelector('section:not([aria-label]) .justify-between > button:last-child');
    clickAt(inPlace, 2);
    expect(storedIds()).toEqual(['a1', 'a2', 'c1', 'c2']);
  });

  it('keeps the focus on the section after Show, on its toggle', () => {
    mount();
    const show = button('Show');
    show.focus();
    press(show);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement.textContent).toMatch(/^Completed/);
    expect(document.activeElement.getAttribute('aria-expanded')).toBe('true');
  });

  it('still clears on a single press of Clear, and hands focus to the quick add', () => {
    mount();
    press(button('Show'));
    const clear = button('Clear');
    clear.focus();
    press(clear);
    expect(storedIds()).toEqual(['a1', 'a2']);
    expect(document.activeElement).toBe(container.querySelector('input[aria-label="Add a task"]'));
  });

  it('clears on a click of Clear made on its own', () => {
    mount();
    press(button('Show'));
    clickAt(button('Clear'), 1);
    expect(storedIds()).toEqual(['a1', 'a2']);
  });
});

describe('the Show all button under Nothing here', () => {
  it('hands focus to the view it chose rather than the page', () => {
    // A tag no open task carries would count as no filter, so the filter is a view with nothing in it.
    localStorageService.saveViewPrefs({ taskView: 'overdue', taskTag: '' });
    mount();
    const showAll = button('Show all 2');
    expect(showAll).toBeTruthy();
    showAll.focus();
    press(showAll);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement.closest('[aria-label="Filter tasks"]')).toBeTruthy();
    // A second press there changes nothing.
    press(document.activeElement);
    expect(storedIds()).toEqual(['a1', 'a2', 'c1', 'c2']);
    expect(container.querySelectorAll('[data-task-check]').length).toBe(2);
  });
});
