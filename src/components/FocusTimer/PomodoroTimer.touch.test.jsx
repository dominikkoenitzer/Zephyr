import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { seenAndTappable } from '../../touch-screen.testkit';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() },
}));

const { default: PomodoroTimer } = await import('./PomodoroTimer');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const DESKTOP = { width: 1280, hover: true };
const TOUCH_LAPTOP = { width: 1280, hover: true, touch: true };
const TABLET_WIDE = { width: 1024, hover: false };
const PHONE = { width: 390, hover: false };

let container;
let root;

const MINE = { id: 'custom-1', name: 'Mine', color: '#c2410c', workTime: 1800, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('focusTimerPresets', JSON.stringify([MINE]));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/focus']}>
        <PomodoroTimer />
      </MemoryRouter>
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const buttons = (label) => [...container.querySelectorAll(`button[aria-label="${label}"]`)];
const reachable = (label, screen) => buttons(label).filter((b) => {
  const s = seenAndTappable(b, screen);
  return s.seen && s.tappable;
});

describe('preset actions on a touch tablet', () => {
  it.each(['Edit Mine', 'Delete Mine', 'Edit Pomodoro'])('shows one %s button a finger can press', (label) => {
    expect(reachable(label)).toHaveLength(1);
    expect(reachable(label, TABLET_WIDE)).toHaveLength(1);
    expect(reachable(label, TOUCH_LAPTOP)).toHaveLength(1);
  });

  it('keeps the mouse screen showing them only on hover, and the phone showing one of each', () => {
    expect(reachable('Edit Mine', DESKTOP)).toHaveLength(0);
    expect(reachable('Delete Mine', DESKTOP)).toHaveLength(0);
    expect(reachable('Edit Mine', PHONE)).toHaveLength(1);
    expect(reachable('Delete Mine', PHONE)).toHaveLength(1);
  });

  it('opens the editor from the button a tablet shows', () => {
    act(() => reachable('Edit Mine')[0].click());
    expect(document.getElementById('preset-name')?.value).toBe('Mine');
  });
});
