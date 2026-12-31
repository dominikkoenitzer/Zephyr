// What a person made and the app can no longer read is copied before anything writes over it, and they are told.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { toast } from 'sonner';

vi.mock('virtual:pwa-register', () => ({ registerSW: () => () => {} }));

const { default: AppLayout } = await import('../app/AppLayout');
const { downloadBackup, mergeBackup } = await import('./backup');
const { finishPhase, readPresets, savePresets } = await import('../services/focusTimer');
const { localStorageService } = await import('../services/localStorage');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const CUT_SESSIONS = '[{"id":"s1","date":"2026-03-02T09:25:00.000Z","duration":1500,"type":"work"}';
const CUT_PRESETS = '[{"id":"custom-1","name":"Thesis","workTime":3000';
const CUT_TASKS = '{"tasks":[{"id":"t1","title":"keep me"}';
const PRESET = { workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 };

const realSet = Storage.prototype.setItem;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  Storage.prototype.setItem = realSet;
  vi.restoreAllMocks();
});

describe('data that does not read', () => {
  it('the session log is kept when the next session ends', () => {
    localStorage.setItem('zephyr_focus_sessions', CUT_SESSIONS);
    finishPhase({ isBreak: false, completed: 0, preset: PRESET, selectedPreset: 'pomodoro', sessionTask: null });
    expect(localStorageService.getFocusSessions()).toHaveLength(1);
    expect(localStorage.getItem('zephyr_focus_sessions_damaged')).toBe(CUT_SESSIONS);
  });

  it('the session log is kept when a backup is merged over it', () => {
    localStorage.setItem('zephyr_focus_sessions', CUT_SESSIONS);
    mergeBackup({ app: 'zephyr', version: 1, data: { zephyr_focus_sessions: '[{"id":"s2","date":"2026-03-03T09:25:00.000Z","duration":1500}]' } });
    expect(localStorage.getItem('zephyr_focus_sessions_damaged')).toBe(CUT_SESSIONS);
  });

  it('the own presets are kept when a new one is saved', () => {
    localStorage.setItem('focusTimerPresets', CUT_PRESETS);
    savePresets([...readPresets(), { id: 'custom-2', name: 'New', ...PRESET }]);
    expect(localStorage.getItem('zephyr_focus_presets_damaged')).toBe(CUT_PRESETS);
  });

  it('a second damaged list is kept beside the first, and the same one only once', () => {
    localStorage.setItem('zephyr_tasks_damaged', 'first');
    localStorage.setItem('zephyr_tasks', CUT_TASKS);
    localStorageService.addTask({ title: 'new' });
    localStorage.setItem('zephyr_tasks', CUT_TASKS);
    localStorageService.addTask({ title: 'newer' });
    expect(localStorage.getItem('zephyr_tasks_damaged')).toBe('first');
    expect(localStorage.getItem('zephyr_tasks_damaged_2')).toBe(CUT_TASKS);
    expect(localStorage.getItem('zephyr_tasks_damaged_3')).toBeNull();
  });

  it('goes into an exported file', async () => {
    localStorage.setItem('zephyr_tasks', CUT_TASKS);
    let blob;
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b) => { blob = b; return 'blob:x'; }, revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadBackup();
    vi.unstubAllGlobals();
    const text = await new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.readAsText(blob);
    });
    expect(JSON.parse(text).data.zephyr_tasks_damaged).toBe(CUT_TASKS);
  });
});

describe('opening the app', () => {
  let root;
  const open = () => {
    const container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
    const router = createMemoryRouter([{ element: <AppLayout />, children: [{ path: 'help', element: <p>Help</p> }] }], { initialEntries: ['/help'] });
    act(() => root.render(<RouterProvider router={router} />));
  };
  const told = (error) => error.mock.calls.find(([title]) => title === 'Some of your data could not be read')?.[1].description;
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('says that data could not be read and that a copy is kept', () => {
    localStorage.setItem('zephyr_tasks', CUT_TASKS);
    const error = vi.spyOn(toast, 'error');
    open();
    expect(told(error)).toBe('A copy is kept here and goes into your next backup.');
    expect(localStorage.getItem('zephyr_tasks_damaged')).toBe(CUT_TASKS);
  });

  it('does not promise a copy that did not fit', () => {
    localStorage.setItem('zephyr_tasks', CUT_TASKS);
    Storage.prototype.setItem = function set(key, value) {
      if (key.includes('_damaged')) throw new DOMException('full', 'QuotaExceededError');
      realSet.call(this, key, value);
    };
    const error = vi.spyOn(toast, 'error');
    open();
    expect(told(error)).toMatch(/^Storage is too full to keep a copy\./);
    expect(localStorage.getItem('zephyr_tasks')).toBe(CUT_TASKS);
  });

  it('says nothing over data that reads, an old null included', () => {
    localStorageService.addTask({ title: 'fine' });
    localStorage.setItem('zephyr_focus_sessions', 'null');
    const error = vi.spyOn(toast, 'error');
    open();
    expect(told(error)).toBeUndefined();
  });
});
