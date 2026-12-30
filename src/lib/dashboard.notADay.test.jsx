import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { applyBackup, readBackup } from './backup';
import { dueLabel, dueSoon, upNext } from './dashboard';
import { bucketOf } from './taskFilters';
import { localStorageService } from '../services/localStorage';
import CommandPalette from '../components/CommandPalette/CommandPalette';
import TaskList from '../components/TaskManager/TaskList';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Wednesday 30 September 2026.
const NOW = new Date(2026, 8, 30, 15, 0, 0);
const record = (tasks) => JSON.stringify({ tasks, cleared: [], lastUpdated: 0 });
const restore = (tasks) => {
  const read = readBackup(JSON.stringify({ app: 'zephyr', version: 1, data: { zephyr_tasks: record(tasks) } }));
  expect(read.ok).toBe(true);
  applyBackup(read.backup);
  return localStorageService.getTasks();
};

beforeEach(() => localStorage.clear());

describe('a due date that is no day, brought in by a backup', () => {
  const someday = { id: 'a', title: 'Paint the fence', dueDate: 'someday', completed: false, tags: [] };
  const dated = { id: 'b', title: 'Water the plants', dueDate: '2026-10-02', completed: false, tags: [] };

  it('reads as no date on the dashboard, as it does in the list', () => {
    const [task] = restore([someday]);
    expect(bucketOf(task, '2026-09-30')).toBe('undated');
    expect(dueLabel(task.dueDate, NOW)).toBe('No date');
  });

  it('is left out of Due soon, which lists dated tasks', () => {
    const tasks = restore([someday, dated]);
    expect(dueSoon(tasks).map((t) => t.id)).toEqual(['b']);
  });

  it('does not go before a dated task in Up next', () => {
    const tasks = restore([{ ...someday, dueDate: '05/01/2027' }, dated]);
    expect(upNext(tasks).id).toBe('b');
  });

  it('gets no date hint in the command palette', () => {
    restore([{ ...someday, dueDate: 'someday' }]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    Element.prototype.scrollIntoView ??= () => {};
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    function Palette() {
      const [open, setOpen] = React.useState(true);
      return <CommandPalette open={open} onOpenChange={setOpen} onShowShortcuts={() => {}} onNewTask={() => {}} />;
    }
    try {
      act(() => root.render(<MemoryRouter><Palette /></MemoryRouter>));
      const field = document.querySelector('input[role="combobox"]');
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'fence');
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const option = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('Paint the fence'));
      expect(option).toBeTruthy();
      expect(option.textContent).not.toMatch(/Invalid|NaN/);
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.useRealTimers();
    }
  }, 20000);

  it('shows no date on its row in the list', () => {
    restore([someday]);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() => root.render(<MemoryRouter><TaskList /></MemoryRouter>));
      expect(container.textContent).toContain('Paint the fence');
      expect(container.textContent).not.toMatch(/invalid date|NaN/i);
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  }, 20000);
});
