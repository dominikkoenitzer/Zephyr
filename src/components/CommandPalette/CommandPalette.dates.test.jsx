import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import CommandPalette from './CommandPalette';
import { localStorageService } from '../../services/localStorage';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container; let root;
function Palette() { const [open, setOpen] = React.useState(true); return <CommandPalette open={open} onOpenChange={setOpen} onShowShortcuts={() => {}} onNewTask={vi.fn()} />; }
beforeEach(() => {
  Element.prototype.scrollIntoView ??= () => {};
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 23, 10, 0, 0));
  localStorageService.saveTasks([{ id: 'a', title: 'Renew passport', dueDate: '2027-12-30', completed: false, tags: [], createdAt: '2026-12-01T08:00:00.000Z' }]);
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  act(() => root.render(<MemoryRouter><Palette /></MemoryRouter>));
});
afterEach(() => { vi.useRealTimers(); act(() => root.unmount()); container.remove(); });

describe('the palette task hint', () => {
  it('names the year of a due date in another year', () => {
    const field = document.querySelector('input[role="combobox"]');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'passport');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const option = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.includes('Renew passport'));
    expect(option.textContent).toContain('2027');
  });
});
