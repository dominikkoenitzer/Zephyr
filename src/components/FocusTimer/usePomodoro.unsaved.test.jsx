import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { toast } = await import('sonner');
const { usePomodoro } = await import('./usePomodoro');
const { STORAGE_KEYS } = await import('../../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// A running session the full storage does not take is gone once the page closes, so the page says so while it runs.
let container;
let root;
let full;
let reason;

const Harness = () => {
  usePomodoro();
  return null;
};
const mount = (path) => {
  container = document.createElement('div');
  root = createRoot(container);
  act(() => root.render(<MemoryRouter initialEntries={[path]}><Harness /></MemoryRouter>));
};
const seconds = (n) => act(() => vi.advanceTimersByTime(n * 1000));
const notices = () => toast.error.mock.calls.filter(([title]) => title === 'Timer not saved').length;

describe('a timer the storage does not take', { timeout: 30_000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    toast.error.mockClear();
    full = true;
    reason = 'QuotaExceededError';
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (full && key === STORAGE_KEYS.TIMER_STATE) throw new DOMException('no', reason);
      write.call(this, key, value);
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is said once while a session runs, not every second', () => {
    mount('/focus?start=1');
    seconds(5);
    expect(notices()).toBe(1);
  });

  it('is said again only after a save went through in between', () => {
    mount('/focus?start=1');
    seconds(2);
    full = false;
    seconds(2);
    full = true;
    seconds(2);
    expect(notices()).toBe(2);
  });

  it('is not said in a browser that blocks site data, which was named at opening', () => {
    reason = 'SecurityError';
    mount('/focus?start=1');
    seconds(2);
    expect(notices()).toBe(0);
  });

  it('is not said while the timer rests, or when it is saved', () => {
    mount('/focus');
    seconds(2);
    expect(notices()).toBe(0);
    act(() => root.unmount());
    full = false;
    mount('/focus?start=1');
    seconds(2);
    expect(notices()).toBe(0);
  });
});
