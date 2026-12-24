import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const task = (id, title, tags, extra = {}) => ({
  id, title, tags, dueDate: null, completed: false, priority: 'medium', description: '', subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z', ...extra,
});

// A backup can bring tags in any case; the list matches them without it.
const TASKS = [
  task('a', 'Send the report', ['Work']),
  task('b', 'Send the report', ['work', 'home']),
  task('c', 'Send the report', []),
  task('d', 'Water the plants', ['home']),
  task('e', 'Send the report', ['Work'], { completed: true }),
];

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

const tagChip = (tag) =>
  [...container.querySelectorAll('[role="group"][aria-label="Filter by tag"] button')].find((b) => b.textContent === `#${tag}`);
const shownIds = () => [...container.querySelectorAll('[data-task-check]')].map((b) => b.getAttribute('data-task-check'));
const allCount = () => container.querySelector('[role="group"][aria-label="Filter tasks"] button span.tabular-nums').textContent;
const rowTag = (id, tag) =>
  container.querySelector(`[data-task-check="${id}"]`).closest('li').querySelector(`button[aria-label="Filter by ${tag}"]`);

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 9, 10, 0, 0));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  localStorageService.saveTasks(TASKS);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
});

describe('TaskList tag filter from a row', () => {
  it('presses the tag chip that matches the filter a capitalised row tag turns on', () => {
    openList();
    act(() => rowTag('a', 'Work').click());

    expect(shownIds()).toEqual(['a', 'b']);
    expect(allCount()).toBe('2');
    expect(tagChip('work').getAttribute('aria-pressed')).toBe('true');
    expect(tagChip('home').getAttribute('aria-pressed')).toBe('false');
  });

  it('turns the filter off again from the same row tag', () => {
    openList();
    act(() => rowTag('a', 'Work').click());
    act(() => rowTag('a', 'Work').click());

    expect(shownIds()).toEqual(['a', 'b', 'c', 'd']);
    expect(tagChip('work').getAttribute('aria-pressed')).toBe('false');
  });

  it('turns the filter off from a lowercase row tag after a capitalised one turned it on', () => {
    openList();
    act(() => rowTag('a', 'Work').click());
    act(() => rowTag('b', 'work').click());

    expect(shownIds()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('presses the chip for a capitalised tag saved as the filter', () => {
    localStorageService.saveViewPrefs({ taskView: 'all', taskTag: 'Work' });
    openList();

    expect(shownIds()).toEqual(['a', 'b']);
    expect(tagChip('work').getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the tasks a summary row counts while a tag filter is on', () => {
    localStorageService.saveTasks([
      task('o', 'Pay rent', [], { dueDate: '2026-12-01' }),
      task('h', 'Water the plants', ['home']),
    ]);
    openList();
    act(() => tagChip('home').click());
    const overdue = [...container.querySelectorAll('section[aria-labelledby="summary-title"] button')]
      .find((b) => b.textContent.startsWith('Overdue'));
    expect(overdue.disabled).toBe(false);
    act(() => overdue.click());
    expect(shownIds()).toEqual(['o']);
  });
});
