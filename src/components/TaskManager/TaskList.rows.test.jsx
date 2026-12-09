import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router-dom';

// In a browser a row that leaves its group stays on the page while it fades
// out; jsdom drops it at once. This stand-in keeps every row that left, the
// way the page looks in the moment the editor hands the focus back.
const lingering = vi.hoisted(() => ({ on: false }));
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal();
  const { Children, Component, createElement } = await import('react');
  class Linger extends Component {
    kept = new Map();
    render() {
      const now = Children.toArray(this.props.children);
      const keys = new Set(now.map((child) => child.key));
      now.forEach((child) => this.kept.set(child.key, child));
      return [...[...this.kept.values()].filter((child) => !keys.has(child.key)), ...now];
    }
  }
  const AnimatePresence = (props) => createElement(lingering.on ? Linger : actual.AnimatePresence, props);
  return { ...actual, AnimatePresence };
});

const { default: TaskList } = await import('./TaskList');
const { localStorageService } = await import('../../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let navigate;

const Navigator = ({ onReady }) => {
  const nav = useNavigate();
  useEffect(() => onReady(nav), [nav, onReady]);
  return null;
};
const keepNavigate = (nav) => { navigate = nav; };

const task = (id, title, dueDate, extra = {}) => ({
  id, title, dueDate, completed: false, priority: 'medium', tags: [], description: '', subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z', ...extra,
});

// Same titles, same dates, mixed tags, open and completed.
const TASKS = [
  task('a', 'Pay rent', '2026-12-09'),
  task('b', 'Pay rent', '2026-12-09', { tags: ['home'] }),
  task('c', 'Pay rent', '2026-12-09', { completed: true, completedAt: '2026-12-08T09:00:00.000Z' }),
  task('d', 'Water the plants', null, { tags: ['home', 'work'] }),
  task('e', 'Pay rent', '2026-12-08', { tags: ['work'] }),
];

const openList = () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/tasks']}>
        <TaskList />
        <Navigator onReady={keepNavigate} />
      </MemoryRouter>
    );
  });
};

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const press = (el) => { act(() => el.focus()); act(() => el.click()); };
const checks = (id) => [...container.querySelectorAll(`[data-task-check="${id}"]`)];
const rowOf = (id) => checks(id).at(-1).closest('li');
const titleButton = (id) => rowOf(id).querySelector('p button');
const editButton = (id) => rowOf(id).querySelector('button[aria-label^="Edit"]');
const groupOf = (el) => el.closest('ul').parentElement.querySelector('h2 span').textContent;
const chip = (label) => [...container.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.startsWith(label));
const dialogButton = (text) => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === text);
const stored = (id) => localStorageService.getTasks().find((t) => t.id === id);

const saveWith = async ({ day, title }) => {
  if (title) {
    const input = document.getElementById('edit-task-title');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    act(() => {
      setValue.call(input, title);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  if (day) {
    press(document.getElementById('edit-due-trigger'));
    press(document.querySelector(`[data-date="${day}"]`));
  }
  press(dialogButton('Save'));
  await settle();
};

beforeEach(() => {
  localStorage.clear();
  lingering.on = false;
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

describe('TaskList focus after an edit is saved', () => {
  it('moves focus to the row in its new group when Save gives it another due day', async () => {
    openList();
    press(titleButton('a'));
    await saveWith({ day: '2026-12-10' });

    expect(stored('a').dueDate).toBe('2026-12-10');
    expect(stored('b').dueDate).toBe('2026-12-09');
    expect(checks('a')).toHaveLength(1);
    expect(document.activeElement).toBe(checks('a')[0]);
    expect(groupOf(document.activeElement)).toBe('Tomorrow');
  });

  it('focuses the row in its new group, not the copy still fading out of the old one', async () => {
    lingering.on = true;
    openList();
    press(titleButton('a'));
    await saveWith({ day: '2026-12-10' });

    expect(checks('a').map(groupOf)).toEqual(['Today', 'Tomorrow']);
    expect(document.activeElement).toBe(checks('a')[1]);
  });

  it('moves focus to the next row when Save takes the row out of the view', async () => {
    openList();
    press(chip('Today'));
    press(titleButton('a'));
    await saveWith({ day: '2026-12-15' });

    expect(stored('a').dueDate).toBe('2026-12-15');
    expect(checks('a')).toHaveLength(0);
    expect(document.activeElement).toBe(checks('b')[0]);
  });

  it('moves focus to the quick add when Save takes the only row out of the view', async () => {
    lingering.on = true;
    openList();
    press(chip('Overdue'));
    press(titleButton('e'));
    await saveWith({ day: '2026-12-09' });

    expect(stored('e').dueDate).toBe('2026-12-09');
    expect(document.activeElement).toBe(container.querySelector('input[aria-label="Add a task"]'));
  });

  it('keeps focus on the button that opened the editor when the row stays where it was', async () => {
    openList();
    press(titleButton('a'));
    await saveWith({ title: 'Pay the rent' });

    expect(stored('a').title).toBe('Pay the rent');
    expect(document.activeElement).toBe(titleButton('a'));
  });

  it('keeps focus on the opener when the row changes day inside a view without groups', async () => {
    openList();
    press(chip('Today'));
    press(editButton('e'));
    await saveWith({ day: '2026-12-09' });

    expect(stored('e').dueDate).toBe('2026-12-09');
    expect(document.activeElement).toBe(editButton('e'));
  });

  it('keeps focus on the row it was on when a completed task opened from a link moves day', async () => {
    openList();
    act(() => titleButton('a').focus());
    act(() => navigate('/tasks?task=c'));
    expect(document.getElementById('edit-task-title').value).toBe('Pay rent');
    await saveWith({ day: '2026-12-10' });

    expect(stored('c').dueDate).toBe('2026-12-10');
    expect(stored('a').dueDate).toBe('2026-12-09');
    expect(document.activeElement).toBe(titleButton('a'));
  });

  it('leaves focus in the quick add when the row was opened with the mouse', async () => {
    openList();
    const quickAdd = container.querySelector('input[aria-label="Add a task"]');
    act(() => quickAdd.focus());
    act(() => rowOf('a').firstElementChild.click());
    await saveWith({ day: '2026-12-10' });

    expect(stored('a').dueDate).toBe('2026-12-10');
    expect(document.activeElement).toBe(quickAdd);
  });
});

describe('TaskList rows by keyboard', () => {
  it('ticks the row it was on and hands focus to the next one, also after a tag filter', () => {
    openList();
    press(checks('a')[0]);
    expect(stored('a').completed).toBe(true);
    expect(stored('b').completed).toBe(false);
    expect(document.activeElement).toBe(checks('b')[0]);

    press(chip('#home'));
    press(checks('b')[0]);
    expect(stored('b').completed).toBe(true);
    expect(stored('d').completed).toBe(false);
    expect(document.activeElement).toBe(checks('d')[0]);
  });
});
