import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { localStorageService } from './localStorage';
import { notificationService } from './notificationService';

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (day, minute = 0) => new Date(2026, 0, day, 9, minute, 0);
const overdueTasks = (ids) => ids.map((id) => ({
  id, title: `Made-up task ${id}`, completed: false, dueDate: '2025-12-20', tags: [], createdAt: '2025-12-01T08:00:00.000Z',
}));
const stored = () => JSON.parse(localStorage.getItem('zephyr_notifications') ?? '[]');
const ofTask = (id) => stored().filter((n) => n.dedupeKey?.startsWith(`task:${id}:overdue:`));

let chimes;
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(1));
  chimes = vi.spyOn(notificationService, 'playNotificationSound').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('notificationService: one entry per overdue task', () => {
  it('keeps one entry for each of 100 overdue tasks over 30 days, and still announces each every day', () => {
    localStorageService.saveTasks(overdueTasks(Array.from({ length: 100 }, (_, i) => `t${i}`)));
    for (let day = 1; day <= 30; day += 1) {
      vi.setSystemTime(at(day));
      chimes.mockClear();
      notificationService.checkTaskDueDates();
      expect(chimes).toHaveBeenCalledTimes(100);
    }
    const list = stored();
    expect(list).toHaveLength(100);
    expect(list.every((n) => n.dedupeKey.endsWith(`:overdue:${dayKey(at(30))}`))).toBe(true);
    expect(list[0].message).toBe('Made-up task t99 was due 41 days ago');
  });

  it('announces today as new and unread when yesterday was read or deleted', () => {
    localStorageService.saveTasks(overdueTasks(['a', 'b', 'c']));
    notificationService.checkTaskDueDates();
    const byTask = (id) => notificationService.getNotifications().find((n) => n.metadata.taskId === id);
    notificationService.markAsRead(byTask('a').id);
    notificationService.deleteNotification(byTask('b').id);

    vi.setSystemTime(at(2));
    chimes.mockClear();
    notificationService.checkTaskDueDates();
    expect(chimes).toHaveBeenCalledTimes(3);
    ['a', 'b', 'c'].forEach((id) => {
      expect(ofTask(id)).toHaveLength(1);
      expect(ofTask(id)[0]).toMatchObject({ dedupeKey: `task:${id}:overdue:${dayKey(at(2))}`, read: false });
      expect(ofTask(id)[0].deleted).toBeUndefined();
    });
    expect(notificationService.getUnreadCount()).toBe(3);
  });

  it('keeps a reminder read or deleted today so, through later checks, a reload and a second tab', () => {
    localStorageService.saveTasks(overdueTasks(['a', 'b']));
    notificationService.checkTaskDueDates();
    vi.setSystemTime(at(2));
    notificationService.checkTaskDueDates();
    const [b, a] = notificationService.getNotifications();
    notificationService.markAsRead(a.id);
    notificationService.deleteNotification(b.id);

    chimes.mockClear();
    const otherTab = new notificationService.constructor();
    vi.spyOn(otherTab, 'playNotificationSound').mockImplementation(() => {});
    for (let minute = 1; minute <= 3; minute += 1) {
      vi.setSystemTime(at(2, minute));
      notificationService.checkTaskDueDates();
      otherTab.checkTaskDueDates();
    }
    expect(chimes).not.toHaveBeenCalled();
    expect(otherTab.playNotificationSound).not.toHaveBeenCalled();
    expect(notificationService.getNotifications().map((n) => [n.metadata.taskId, n.read])).toEqual([['a', true]]);
    expect(stored()).toHaveLength(2);
  });

  it('stays quiet every minute when the clock is set back to a day already announced', () => {
    localStorageService.saveTasks(overdueTasks(['a', 'b']));
    for (let day = 1; day <= 3; day += 1) {
      vi.setSystemTime(at(day));
      notificationService.checkTaskDueDates();
    }
    const before = localStorage.getItem('zephyr_notifications');
    chimes.mockClear();
    for (let minute = 0; minute < 3; minute += 1) {
      vi.setSystemTime(at(2, minute));
      notificationService.checkTaskDueDates();
    }
    expect(chimes).not.toHaveBeenCalled();
    expect(localStorage.getItem('zephyr_notifications')).toBe(before);
  });

  it('keeps each task apart when its id holds a colon or is a number', () => {
    localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [...overdueTasks(['x:y', 'y']), { ...overdueTasks(['n'])[0], id: 7 }] }));
    for (let day = 1; day <= 3; day += 1) {
      vi.setSystemTime(at(day));
      notificationService.checkTaskDueDates();
    }
    expect(stored().map((n) => n.dedupeKey)).toEqual([
      `task:7:overdue:${dayKey(at(3))}`, `task:y:overdue:${dayKey(at(3))}`, `task:x:y:overdue:${dayKey(at(3))}`,
    ]);
  });

  it('keeps one entry for a task whose id from a backup holds a line break', () => {
    localStorageService.saveTasks(overdueTasks(['a\nb', 'b']));
    for (let day = 1; day <= 3; day += 1) {
      vi.setSystemTime(at(day));
      notificationService.checkTaskDueDates();
    }
    expect(stored().map((n) => n.dedupeKey)).toEqual([`task:b:overdue:${dayKey(at(3))}`, `task:a\nb:overdue:${dayKey(at(3))}`]);
  });

  it('loses no older entry and chimes once when storage refuses the write', () => {
    localStorageService.saveTasks(overdueTasks(['a', 'b']));
    notificationService.checkTaskDueDates();
    const before = localStorage.getItem('zephyr_notifications');
    // A day no other case here uses: the service remembers refused keys for as long as it lives.
    vi.setSystemTime(new Date(2026, 5, 1, 9, 0, 0));
    const realSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === 'zephyr_notifications') throw new DOMException('full', 'QuotaExceededError');
      return realSetItem.call(this, key, value);
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    chimes.mockClear();
    notificationService.checkTaskDueDates();
    vi.setSystemTime(new Date(2026, 5, 1, 9, 1, 0));
    notificationService.checkTaskDueDates();
    expect(chimes).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('zephyr_notifications')).toBe(before);
    expect(notificationService.getNotifications()).toHaveLength(2);
  });

  it('announces a task every day again once a clock that stood a week ahead is put right', () => {
    localStorageService.saveTasks(overdueTasks(['a']));
    notificationService.checkTaskDueDates();
    vi.setSystemTime(at(8));
    notificationService.checkTaskDueDates();
    for (let day = 2; day <= 8; day += 1) {
      vi.setSystemTime(at(day));
      chimes.mockClear();
      notificationService.checkTaskDueDates();
      notificationService.checkTaskDueDates();
      expect(chimes).toHaveBeenCalledTimes(1);
      expect(ofTask('a').map((n) => n.dedupeKey)).toEqual([`task:a:overdue:${dayKey(at(day))}`]);
    }
  });

  it('leaves entries without a key or with a key of another form alone', () => {
    const others = [
      { id: 'o1', type: 'task', title: 'Task overdue', message: 'm', read: false, createdAt: at(1).toISOString(), dedupeKey: 'task:a:overdue:x' },
      { id: 'o2', type: 'timer', title: 'Session complete', message: 'm', read: true, createdAt: at(1).toISOString(), dedupeKey: null },
      { id: 'o3', type: 'task', title: 'Task due today', message: 'm', read: false, createdAt: at(1).toISOString(), dedupeKey: `task:a:due-today:${dayKey(at(1))}` },
      { id: 'o4', type: 'task', title: 'Note', message: 'm', read: false, createdAt: at(1).toISOString() },
    ];
    localStorage.setItem('zephyr_notifications', JSON.stringify(others));
    localStorageService.saveTasks(overdueTasks(['a']));
    vi.setSystemTime(at(2));
    notificationService.checkTaskDueDates();
    vi.setSystemTime(at(3));
    notificationService.checkTaskDueDates();
    expect(stored().slice(1)).toEqual(others);
    expect(stored()[0].dedupeKey).toBe(`task:a:overdue:${dayKey(at(3))}`);
  });

  it('keeps the last entry of a task that is finished, and replaces it when a new due date is missed', () => {
    localStorageService.saveTasks(overdueTasks(['a']));
    notificationService.checkTaskDueDates();
    localStorageService.saveTasks([{ ...overdueTasks(['a'])[0], completed: true }]);
    vi.setSystemTime(at(2));
    notificationService.checkTaskDueDates();
    expect(ofTask('a').map((n) => n.dedupeKey)).toEqual([`task:a:overdue:${dayKey(at(1))}`]);

    localStorageService.saveTasks([{ ...overdueTasks(['a'])[0], dueDate: dayKey(at(4)) }]);
    vi.setSystemTime(at(5));
    chimes.mockClear();
    notificationService.checkTaskDueDates();
    expect(chimes).toHaveBeenCalledTimes(1);
    expect(ofTask('a')).toHaveLength(1);
    expect(ofTask('a')[0]).toMatchObject({ dedupeKey: `task:a:overdue:${dayKey(at(5))}`, message: 'Made-up task a was due 1 day ago', read: false });
  });
});
