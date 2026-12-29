import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/notificationService', () => ({
  notificationService: { createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() },
}));

const { default: PomodoroTimer } = await import('./PomodoroTimer');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const MINE = { id: 'custom-1', name: 'Mine', color: '#c2410c', workTime: 1800, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };
const OTHER = { ...MINE, id: 'custom-2', name: 'Other' };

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

describe('deleting a preset from the keyboard', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    ['the next preset', [MINE, OTHER], 'Other'],
    ['the one before when it was the last', [OTHER, MINE], 'Other'],
  ])('hands focus to %s', (_, presets, next) => {
    localStorage.setItem('focusTimerPresets', JSON.stringify(presets));
    render();
    const del = container.querySelector('button[aria-label="Delete Mine"]');
    act(() => {
      del.focus();
      del.click();
    });
    expect(container.querySelector('button[aria-label="Delete Mine"]')).toBeNull();
    expect(document.activeElement?.textContent).toBe(next);
  });
});
