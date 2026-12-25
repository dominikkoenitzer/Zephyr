import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('../../services/notificationService', () => ({
  notificationService: { allows: () => false, createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() },
}));

const { default: PomodoroTimer } = await import('./PomodoroTimer');
const { localStorageService } = await import('../../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
const dialog = () => document.querySelector('[role="dialog"]');
const running = () => localStorageService.getTimerState().isRunning;

describe('another preset during a session', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorageService.saveTimerState({
      timeLeft: 600, isRunning: true, isBreak: false, pomodorosCompleted: 0,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500,
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(<MemoryRouter initialEntries={['/focus']}><PomodoroTimer /></MemoryRouter>);
    });
    act(() => button('Short Focus').click());
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('asks, with Keep going in focus', () => {
    expect(dialog().textContent).toContain('End this session?');
    expect(document.activeElement).toBe(button('Keep going'));
    expect(running()).toBe(true);
  });

  it('Escape keeps the session', () => {
    act(() => {
      dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(dialog()).toBeNull();
    expect(running()).toBe(true);
  });

  it('End session ends it and takes the preset', () => {
    act(() => button('End session').click());
    expect(dialog()).toBeNull();
    expect([running(), localStorageService.getTimerState().timeLeft]).toEqual([false, 900]);
    expect(localStorage.getItem('selectedFocusPreset')).toBe('short');
  });
});
