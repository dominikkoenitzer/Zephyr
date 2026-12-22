// What the app reads at start and from a backup file when the stored data is broken, old or very large.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { applyBackup, collectBackupData, mergeBackup, readBackup } from './backup';
import { dashboardStats, dueLabel, focusByDay, recentSessions } from './dashboard';
import { countsByView, groupTasks, todayKey } from './taskFilters';
import { activeStreak } from './streak';
import { DEFAULT_SETTINGS, localStorageService } from '../services/localStorage';
import { readPresets } from '../services/focusTimer';
import { notificationService } from '../services/notificationService';
import { themeService } from '../services/themeService';

const now = new Date('2026-12-18T12:00:00');
const file = (data) => JSON.stringify({ app: 'zephyr', version: 1, data });
const bigTasks = (count) => Array.from({ length: count }, (_, i) => ({
  id: `task-${i}`, title: `Task ${i}`, description: 'x'.repeat(1000), completed: false, tags: [], createdAt: '2026-12-01T10:00:00.000Z',
}));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('stored values that are not what the app wrote', () => {
  const keys = [
    'zephyr_tasks', 'zephyr_focus_sessions', 'zephyr_focus_streak', 'zephyr_settings', 'zephyr_view_prefs', 'zephyr_last_focus_session',
    'zephyr_timer_state', 'zephyr_notifications', 'zephyr_notification_settings', 'focusTimerPresets', 'selectedFocusPreset', 'theme',
  ];

  it.each(['not json', '{', 'null', '5', '"text"', 'true', '[]', '{}', '[null]'])('reads %s under every key as nothing stored', (raw) => {
    keys.forEach((key) => localStorage.setItem(key, raw));
    expect(localStorageService.getTasks()).toEqual([]);
    expect(localStorageService.getClearedTasks()).toEqual([]);
    expect(localStorageService.getFocusSessions()).toEqual([]);
    expect(activeStreak(localStorageService.getFocusStreak(), now)).toBe(0);
    expect({ ...DEFAULT_SETTINGS, ...localStorageService.getSettings() }).toMatchObject(DEFAULT_SETTINGS);
    expect(localStorageService.getViewPrefs()).toEqual({});
    expect(notificationService.getNotifications()).toEqual([]);
    expect(notificationService.getSettings()).toMatchObject({ tasks: { enabled: true }, timer: { enabled: true } });
    expect(readPresets().map((preset) => preset.id)).toEqual(['pomodoro', 'short', 'long', 'meditation', 'custom']);
    expect(themeService.getPreference()).toBe('system');
  });

  it('keeps the other keys when one of them is broken', () => {
    localStorage.setItem('zephyr_tasks', '{"tasks":[{"id":"t1","title":"Write"}]}');
    localStorage.setItem('zephyr_focus_sessions', '{');
    localStorage.setItem('zephyr_settings', 'null');
    expect(localStorageService.getTasks().map((task) => task.title)).toEqual(['Write']);
    expect(localStorageService.getFocusSessions()).toEqual([]);
    expect(localStorage.getItem('zephyr_tasks')).toBe('{"tasks":[{"id":"t1","title":"Write"}]}');
  });

  it('counts and groups tasks and sessions whose dates do not parse', () => {
    const tasks = [
      { id: 'a', title: 'A', completed: false, tags: [], dueDate: 'not a date', createdAt: 'nope' },
      { id: 'b', title: 'B', completed: true, tags: [], completedAt: 'zz', createdAt: 5 },
    ];
    const sessions = [{ id: 's', date: 'nope', duration: 1500, type: 'work' }, { id: 't', date: 5, duration: 'long' }];
    localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks }));
    localStorage.setItem('zephyr_focus_sessions', JSON.stringify(sessions));
    const read = localStorageService.getTasks();
    expect(dashboardStats(read, localStorageService.getFocusSessions(), now)).toMatchObject({ open: 1, done: 1, total: 2, doneThisWeek: 0, focusMinutes: 0 });
    expect(countsByView(read, '', todayKey(now)).all).toBe(1);
    expect(groupTasks(read, todayKey(now)).flatMap((group) => group.tasks)).toHaveLength(2);
    expect(focusByDay(localStorageService.getFocusSessions(), now).every((day) => day.minutes === 0)).toBe(true);
    expect(recentSessions(localStorageService.getFocusSessions())).toHaveLength(2);
    expect(() => dueLabel('not a date', now)).not.toThrow();
  });
});

describe('data as older versions stored it', () => {
  it('reads a 2025 task list with timestamp ids, a folder and no tags', () => {
    localStorage.setItem('zephyr_tasks', JSON.stringify({
      tasks: [{ id: '1756650000000', title: 'Old', description: '', completed: true, priority: 'high', dueDate: '2025-09-01', folderId: 'f1', createdAt: '2025-08-31T10:00:00.000Z' }],
      lastUpdated: 1756650000000,
    }));
    localStorage.setItem('zephyr_focus_sessions', '[{"id":"1756650000001","duration":25,"type":"focus","date":"2025-08-31T10:30:00.000Z"}]');
    localStorage.setItem('zephyr_settings', '{"workDuration":25,"soundEnabled":true,"theme":"dark","lastUpdated":1756650000000}');
    expect(localStorageService.getTasks()).toHaveLength(1);
    expect(localStorageService.getClearedTasks()).toEqual([]);
    expect(dashboardStats(localStorageService.getTasks(), localStorageService.getFocusSessions(), now)).toMatchObject({ done: 1, total: 1 });
    expect(localStorageService.getSettings().theme).toBe('dark');
  });

  it('exports and imports that data, the keys of removed features included', () => {
    const old = {
      zephyr_tasks: '{"tasks":[{"id":"1756650000000","title":"Old","completed":false,"folderId":"f1"}],"lastUpdated":1}',
      zephyr_task_folders: '{"folders":[{"id":"f1","name":"Work"}],"lastUpdated":1}',
      zephyr_notes: '[{"id":"1","title":"Note","content":"text"}]',
      zephyr_calendar_events: '{"events":[],"lastUpdated":1}',
      zephyr_journal_entries: '[{"id":"1","mood":"good"}]',
      gardenTheme: 'forest',
    };
    Object.entries(old).forEach(([key, value]) => localStorage.setItem(key, value));
    const result = readBackup(file(collectBackupData()));
    expect(result.ok).toBe(true);
    localStorage.clear();
    applyBackup(result.backup);
    const { gardenTheme, ...carried } = old;
    expect(gardenTheme).toBe('forest');
    expect(collectBackupData()).toEqual(carried);
  });
});

describe('data of 5 MB and more', () => {
  it('reads a stored task list of more than 5 MB', () => {
    const stored = JSON.stringify({ tasks: bigTasks(5200) });
    expect(stored.length).toBeGreaterThan(5 * 1024 * 1024);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => (key === 'zephyr_tasks' ? stored : null));
    expect(localStorageService.getTasks()).toHaveLength(5200);
  });

  it('reads a backup file of more than 5 MB, and a Merge the browser refuses changes nothing', () => {
    localStorage.setItem('zephyr_tasks', '{"tasks":[{"id":"t1","title":"Write"}],"cleared":[],"lastUpdated":1}');
    localStorage.setItem('zephyr_focus_streak', '{"count":3,"lastDate":"Thu Dec 17 2026"}');
    const before = collectBackupData();
    const text = file({ zephyr_tasks: JSON.stringify({ tasks: bigTasks(5200) }), zephyr_focus_streak: '{"count":9,"lastDate":"Fri Dec 18 2026"}' });
    expect(text.length).toBeGreaterThan(5 * 1024 * 1024);
    const result = readBackup(text);
    expect(result.ok).toBe(true);
    const realSet = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (String(value).length > 1024 * 1024) {
        const error = new Error('quota');
        error.name = 'QuotaExceededError';
        throw error;
      }
      return realSet.call(this, key, value);
    });
    expect(() => mergeBackup(result.backup)).toThrow('quota');
    expect(() => applyBackup(result.backup)).toThrow('quota');
    expect(collectBackupData()).toEqual(before);
  });

  it('keeps the stored list when a save does not fit', () => {
    localStorageService.addTask({ title: 'Write' });
    const before = localStorage.getItem('zephyr_tasks');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      const error = new Error('quota');
      error.name = 'QuotaExceededError';
      throw error;
    });
    expect(localStorageService.addTask({ title: 'x'.repeat(6 * 1024 * 1024) })).toBeNull();
    expect(localStorage.getItem('zephyr_tasks')).toBe(before);
  });
});
