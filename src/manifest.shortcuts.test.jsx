import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('./services/notificationService', async (importOriginal) => {
  const { notificationService: real } = await importOriginal();
  return {
    notificationService: {
      allows: real.allows.bind(real), createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn(),
    },
  };
});

const { usePomodoro } = await import('./components/FocusTimer/usePomodoro');
const { localStorageService } = await import('./services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const manifest = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'manifest.webmanifest'), 'utf8')
);
const starting = manifest.shortcuts.filter((s) => /start a focus session/i.test(s.description));

let container;
let root;
let timer;

const Harness = () => {
  timer = usePomodoro();
  return null;
};

const open = (url) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<MemoryRouter initialEntries={[url]}><Harness /></MemoryRouter>));
};

describe('the installed app menu', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  it('has the entry that says it starts a focus session', () => {
    expect(starting.map((s) => s.name)).toEqual(['Focus Timer']);
    open('/focus');
  });

  it('starts one from that entry, as the palette command of the same words does', () => {
    open(starting[0].url);
    expect(timer.isRunning).toBe(true);
    expect(timer.isBreak).toBe(false);
    expect(localStorageService.getTimerState().isRunning).toBe(true);
  });

  it('starts one from that entry when a break only waits', () => {
    localStorageService.saveTimerState({
      timeLeft: 300, isRunning: false, isBreak: true, pomodorosCompleted: 1,
      workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 300, longBreak: false, focusTask: null, actedAt: 1,
    });
    open(starting[0].url);
    expect(timer.isRunning).toBe(true);
    expect(timer.isBreak).toBe(false);
  });
});
