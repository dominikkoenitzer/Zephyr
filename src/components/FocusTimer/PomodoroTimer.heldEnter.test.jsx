import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/notificationService', () => ({
  notificationService: { allows: () => false, createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() },
}));

const { default: PomodoroTimer } = await import('./PomodoroTimer');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const MINE = { id: 'custom-1', name: 'Mine', color: '#c2410c', workTime: 1800, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
const OTHER = { ...MINE, id: 'custom-2', name: 'Other', workTime: 3000 };

const render = () => {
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
};

// A held Enter: the first keydown and its repeats go to whatever has focus, each followed by the click a browser makes unless the keydown was cancelled.
const holdEnter = (el, repeats) => {
  act(() => el.focus());
  for (let i = 0; i <= repeats; i += 1) {
    const target = document.activeElement;
    const event = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat: i > 0, bubbles: true, cancelable: true });
    act(() => { target.dispatchEvent(event); });
    if (!event.defaultPrevented) act(() => target.click());
  }
};

describe('deleting a preset under a held Enter', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('deletes the preset and does not choose the one focus was handed to', () => {
    localStorage.setItem('focusTimerPresets', JSON.stringify([MINE, OTHER]));
    render();
    const chosenBefore = container.querySelector('button[aria-pressed="true"]').textContent;
    holdEnter(container.querySelector('button[aria-label="Delete Mine"]'), 5);
    expect(container.querySelector('button[aria-label="Delete Mine"]')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Other');
    expect(document.activeElement.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('button[aria-pressed="true"]').textContent).toBe(chosenBefore);
  });
});

describe('full screen under a held Enter', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const button = (label) => document.querySelector(`button[aria-label="${label}"]`);

  it('opens full screen once and leaves the timer alone', () => {
    render();
    holdEnter(button('Full screen'), 5);
    expect(button('Exit fullscreen')).not.toBeNull();
    expect(document.activeElement).toBe(button('Start timer'));
    expect(button('Pause timer')).toBeNull();
  });

  it('leaves full screen once and does not open it again', () => {
    render();
    act(() => button('Full screen').click());
    holdEnter(button('Exit fullscreen'), 5);
    expect(button('Exit fullscreen')).toBeNull();
    expect(document.activeElement).toBe(button('Full screen'));
    expect(button('Pause timer')).toBeNull();
  });
});

