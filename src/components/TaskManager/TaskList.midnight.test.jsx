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

const field = () => container.querySelector('input[aria-label="Add a task"]');
const preview = () => container.querySelector('[aria-live="polite"]').textContent;
// The tab comes back after the night: the day is looked at again.
const nextMorning = () => {
  vi.setSystemTime(new Date(2026, 11, 10, 0, 5, 0));
  act(() => document.dispatchEvent(new Event('visibilitychange')));
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 9, 23, 55, 0));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<MemoryRouter initialEntries={['/tasks']}><TaskList /></MemoryRouter>));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the quick add preview left open across midnight', () => {
  it.each([
    ['Call the plumber tomorrow', 'tomorrow', '2026-12-11'],
    ['Water the ferns today', 'today', '2026-12-10'],
  ])('reads "%s" for the new day, the day Add saves', (line, label, saved) => {
    type(field(), line);
    expect(preview()).toContain(label);

    nextMorning();
    expect(preview()).toContain(label);

    act(() => field().form.requestSubmit());
    expect(localStorageService.getTasks()[0].dueDate.slice(0, 10)).toBe(saved);
  });
});
