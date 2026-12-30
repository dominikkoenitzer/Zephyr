import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('../../services/notificationService', async (importOriginal) => {
  const { notificationService: real } = await importOriginal();
  return {
    notificationService: {
      allows: real.allows.bind(real), createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn(),
    },
  };
});

const { usePomodoro } = await import('./usePomodoro');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let timer;

const Harness = () => {
  timer = usePomodoro();
  return null;
};

const mount = () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/focus']}>
        <Harness />
      </MemoryRouter>
    );
  });
};

const seconds = (n) => act(() => vi.advanceTimersByTime(n * 1000));
const press = (key, code) =>
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
  });

describe('the timer keys on layouts without Latin letters', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 9, 0));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it.each([
    ['Russian', { f: 'а', s: 'ы', r: 'к' }],
    ['Greek', { f: 'φ', s: 'σ', r: 'ρ' }],
  ])('takes F, S and R on a %s layout', (_, keys) => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);

    press(keys.f, 'KeyF');
    expect(timer.isFullScreen).toBe(true);
    press(keys.s, 'KeyS');
    expect(timer.isBreak).toBe(true);
    press(keys.r, 'KeyR');
    expect(timer.isRunning).toBe(false);
    expect(timer.timeLeft).toBe(timer.currentSessionTime);
  });

  it('keeps the letter printed on the cap on a Latin layout', () => {
    mount();
    act(() => timer.toggleTimer());
    seconds(60);
    // Dvorak: the cap R sits where QWERTY has O, and the cap F where it has Y; the cap on QWERTY's F is U.
    press('u', 'KeyF');
    expect(timer.isFullScreen).toBe(false);
    press('f', 'KeyY');
    expect(timer.isFullScreen).toBe(true);
    press('r', 'KeyO');
    expect(timer.isRunning).toBe(false);
  });
});
