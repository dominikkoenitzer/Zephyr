import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Link, MemoryRouter } from 'react-router-dom';

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../../services/notificationService', () => ({
  notificationService: { allows: () => false, createNotification: vi.fn(), playChime: vi.fn(), unlockSound: vi.fn(), showOsNotification: vi.fn() },
}));

const { default: PomodoroTimer } = await import('./PomodoroTimer');
const { localStorageService } = await import('../../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Focus started on another task while a focus session on the first one is under way.
const A = { id: 'task-a', title: 'Write the report' };
const B = { id: 'task-b', title: 'Plan the trip' };

let container;
let root;

const mount = (entry) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <Link to="/focus?start=1" state={{ task: B }}>Focus on B</Link>
        <PomodoroTimer />
      </MemoryRouter>
    );
  });
};

const timerOn = (task, { timeLeft = 300, isRunning = true, isBreak = false } = {}) =>
  localStorageService.saveTimerState({
    timeLeft, isRunning, isBreak, pomodorosCompleted: 0,
    workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: isBreak ? 300 : 1500, focusTask: task, actedAt: 1,
  });
const fromRow = { pathname: '/focus', search: '?start=1', state: { task: B } };
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
const dialog = () => document.querySelector('[role="dialog"]');
const stored = () => {
  const s = localStorageService.getTimerState();
  return { task: s.focusTask?.title ?? null, timeLeft: s.timeLeft, isRunning: s.isRunning };
};
const logged = () => localStorageService.getFocusSessions().map((s) => [s.duration, s.task?.title ?? null]);
const seconds = (n) => act(() => vi.advanceTimersByTime(n * 1000));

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

describe('focus started on another task while a session runs', () => {
  it('asks first and keeps the session on the first task meanwhile', () => {
    timerOn(A);
    mount(fromRow);
    expect(dialog()?.textContent).toContain('End this session?');
    expect(stored()).toEqual({ task: 'Write the report', timeLeft: 300, isRunning: true });
  });

  it('Keep going logs the whole session under the first task', () => {
    timerOn(A);
    mount(fromRow);
    act(() => button('Keep going').click());
    expect(dialog()).toBeNull();
    seconds(301);
    expect(logged()).toEqual([[1500, 'Write the report']]);
  });

  it('End session starts a fresh session on the new task, which gets only its own time', () => {
    timerOn(A);
    mount(fromRow);
    act(() => button('End session').click());
    expect(dialog()).toBeNull();
    expect(stored()).toEqual({ task: 'Plan the trip', timeLeft: 1500, isRunning: true });
    seconds(301);
    expect(logged()).toEqual([]);
    seconds(1200);
    expect(logged()).toEqual([[1500, 'Plan the trip']]);
  });

  it('asks for a paused session too, and does not start it meanwhile', () => {
    localStorageService.addTask(B);
    timerOn(A, { isRunning: false });
    mount(`/focus?start=1&task=${B.id}`);
    expect(dialog()?.textContent).toContain('End this session?');
    expect(stored()).toEqual({ task: 'Write the report', timeLeft: 300, isRunning: false });
  });

  it('asks when the command that resumes the last task names another one', () => {
    localStorageService.saveLastSession({ presetId: 'pomodoro', duration: 1500, task: B, completedAt: new Date().toISOString() });
    timerOn(A);
    mount('/focus?resume=1&start=1');
    expect(dialog()?.textContent).toContain('End this session?');
    expect(stored().task).toBe('Write the report');
  });

  it('asks again on a second arrival from the open Focus page', () => {
    timerOn(A);
    mount('/focus');
    act(() => [...document.querySelectorAll('a')].find((a) => a.textContent === 'Focus on B').click());
    act(() => button('Keep going').click());
    act(() => [...document.querySelectorAll('a')].find((a) => a.textContent === 'Focus on B').click());
    expect(dialog()?.textContent).toContain('End this session?');
    expect(stored().task).toBe('Write the report');
  });
});

describe('focus started on a task where nothing is lost', () => {
  it('keeps the clock for the same task, without asking', () => {
    timerOn(B);
    mount(fromRow);
    expect(dialog()).toBeNull();
    expect(stored()).toEqual({ task: 'Plan the trip', timeLeft: 300, isRunning: true });
  });

  it('starts on the new task from rest, without asking', () => {
    timerOn(A, { timeLeft: 1500, isRunning: false });
    mount(fromRow);
    expect(dialog()).toBeNull();
    expect(stored()).toEqual({ task: 'Plan the trip', timeLeft: 1500, isRunning: true });
  });

  it('names the new task during a break, without asking', () => {
    timerOn(A, { timeLeft: 200, isBreak: true });
    mount(fromRow);
    expect(dialog()).toBeNull();
    expect(stored()).toEqual({ task: 'Plan the trip', timeLeft: 200, isRunning: true });
  });
});
