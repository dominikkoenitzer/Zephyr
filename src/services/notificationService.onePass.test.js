import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { localStorageService, CHANGE_EVENT } from './localStorage';
import { notificationService } from './notificationService';

const overdueTasks = (n) => Array.from({ length: n }, (_, i) => ({
  id: `t${i}`, title: `Made-up task ${i}`, completed: false, dueDate: '2025-12-20', tags: [], createdAt: '2025-12-01T08:00:00.000Z',
}));

let writes;
const realSetItem = Storage.prototype.setItem;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 1, 9, 0, 0));
  vi.spyOn(notificationService, 'playNotificationSound').mockImplementation(() => {});
  writes = 0;
  // Not a spy: a spy would keep every stored list it was handed.
  Storage.prototype.setItem = function (key, value) {
    if (key === 'zephyr_notifications') writes += 1;
    return realSetItem.call(this, key, value);
  };
});

afterEach(() => {
  Storage.prototype.setItem = realSetItem;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('notificationService: one check, one write', () => {
  it('writes the reminder list once for a check that adds a reminder to every overdue task', () => {
    localStorageService.saveTasks(overdueTasks(100));
    for (let day = 0; day < 3; day += 1) {
      vi.setSystemTime(new Date(2026, 0, 1 + day, 9, 0, 0));
      writes = 0;
      notificationService.checkTaskDueDates();
      expect(writes).toBe(1);
    }
    // One reminder kept for each task, today's, and still a chime for each task and day.
    const stored = notificationService.readStored();
    expect(stored).toHaveLength(100);
    expect(new Set(stored.map((n) => n.dedupeKey)).size).toBe(100);
    expect(stored.every((n) => n.dedupeKey.endsWith(':overdue:2026-01-03'))).toBe(true);
    expect(notificationService.playNotificationSound).toHaveBeenCalledTimes(300);
  });

  it('tells the app about the change once a check', () => {
    localStorageService.saveTasks(overdueTasks(20));
    const seen = vi.fn();
    window.addEventListener(CHANGE_EVENT, seen);
    try {
      notificationService.checkTaskDueDates();
    } finally {
      window.removeEventListener(CHANGE_EVENT, seen);
    }
    expect(notificationService.getNotifications()).toHaveLength(20);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when every reminder of the day is already there', () => {
    localStorageService.saveTasks(overdueTasks(20));
    notificationService.checkTaskDueDates();
    writes = 0;
    notificationService.checkTaskDueDates();
    expect(writes).toBe(0);
    expect(notificationService.getNotifications()).toHaveLength(20);
  });

  it('keeps the newest reminder first, as one at a time did', () => {
    localStorageService.saveTasks(overdueTasks(3));
    notificationService.checkTaskDueDates();
    expect(notificationService.getNotifications().map((n) => n.metadata.taskId)).toEqual(['t2', 't1', 't0']);
  });

  it('chimes each due task once, not on every check, when the list cannot be saved', () => {
    // A day no other case here uses: the service remembers refused keys for as long as it lives.
    vi.setSystemTime(new Date(2026, 1, 1, 9, 0, 0));
    localStorageService.saveTasks(overdueTasks(3));
    Storage.prototype.setItem = function (key, value) {
      if (key === 'zephyr_notifications') throw new DOMException('full', 'QuotaExceededError');
      return realSetItem.call(this, key, value);
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    notificationService.checkTaskDueDates();
    const refused = quiet.mock.calls.length;
    notificationService.checkTaskDueDates();
    expect(notificationService.playNotificationSound).toHaveBeenCalledTimes(3);
    // The second check tries no write at all.
    expect(refused).toBeGreaterThan(0);
    expect(quiet).toHaveBeenCalledTimes(refused);
  });

  it('keeps the reminders that fit when storage takes only some of a check', () => {
    // Another day of its own, for the same reason as above.
    vi.setSystemTime(new Date(2026, 2, 1, 9, 0, 0));
    localStorageService.saveTasks(overdueTasks(3));
    Storage.prototype.setItem = function (key, value) {
      if (key === 'zephyr_notifications' && JSON.parse(value).length > 2) throw new DOMException('full', 'QuotaExceededError');
      return realSetItem.call(this, key, value);
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    notificationService.checkTaskDueDates();
    expect(notificationService.getNotifications().map((n) => n.metadata.taskId)).toEqual(['t1', 't0']);
    notificationService.checkTaskDueDates();
    expect(notificationService.getNotifications()).toHaveLength(2);
    expect(notificationService.playNotificationSound).toHaveBeenCalledTimes(3);
  });
});
